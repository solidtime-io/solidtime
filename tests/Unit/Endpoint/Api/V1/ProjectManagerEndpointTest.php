<?php

declare(strict_types=1);

namespace Tests\Unit\Endpoint\Api\V1;

use App\Enums\ExportFormat;
use App\Enums\Role;
use App\Enums\TimeEntryAggregationType;
use App\Enums\TimeEntryAggregationTypeInterval;
use App\Http\Controllers\Api\V1\ChartController;
use App\Http\Controllers\Api\V1\MemberController;
use App\Http\Controllers\Api\V1\TimeEntryController;
use App\Models\Member;
use App\Models\Organization;
use App\Models\Project;
use App\Models\TimeEntry;
use App\Models\User;
use App\Service\PermissionStore;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;
use Laravel\Passport\Passport;
use PHPUnit\Framework\Attributes\UsesClass;

#[UsesClass(TimeEntryController::class)]
#[UsesClass(MemberController::class)]
#[UsesClass(ChartController::class)]
class ProjectManagerEndpointTest extends ApiEndpointTestAbstract
{
    private User $user;

    private Organization $organization;

    private Member $projectManager;

    private Member $colleague;

    /** Member only of projects the project manager is not a member of */
    private Member $stranger;

    private Project $ownProject;

    private Project $otherProject;

    private Project $publicProject;

    /** @var array<string, TimeEntry> */
    private array $entries;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');

        $data = $this->createUserWithRole(Role::ProjectManager);
        $this->user = $data->user;
        $this->organization = $data->organization;
        $this->projectManager = $data->member;
        $this->colleague = Member::factory()->forOrganization($this->organization)->role(Role::Employee)->create();
        $this->stranger = Member::factory()->forOrganization($this->organization)->role(Role::Employee)->create();

        $this->ownProject = Project::factory()->forOrganization($this->organization)->isPrivate()
            ->addMember($this->projectManager)->addMember($this->colleague)->create();
        $this->otherProject = Project::factory()->forOrganization($this->organization)->isPrivate()
            ->addMember($this->colleague)->addMember($this->stranger)->create();
        $this->publicProject = Project::factory()->forOrganization($this->organization)->isPublic()
            ->addMember($this->stranger)->create();

        $now = Carbon::now()->subHours(12);
        $entry = fn (Member $member, ?Project $project, string $description, int $minutesAgo): TimeEntry => TimeEntry::factory()
            ->forOrganization($this->organization)
            ->forMember($member)
            ->forProject($project)
            ->startWithDuration($now->copy()->subMinutes($minutesAgo), 60)
            ->create(['description' => $description, 'billable' => true]);

        // The hidden entries are the latest, so a missing scope shows up in the team activity
        $this->entries = [
            'colleague-own-project' => $entry($this->colleague, $this->ownProject, 'colleague-own-project', 50),
            'pm-no-project' => $entry($this->projectManager, null, 'pm-no-project', 40),
            'pm-public-project' => $entry($this->projectManager, $this->publicProject, 'pm-public-project', 30),
            'colleague-other-project' => $entry($this->colleague, $this->otherProject, 'colleague-other-project', 20),
            'colleague-no-project' => $entry($this->colleague, null, 'colleague-no-project', 10),
            'stranger-public-project' => $entry($this->stranger, $this->publicProject, 'stranger-public-project', 5),
        ];
    }

    /**
     * @return array<string>
     */
    private function visible(): array
    {
        return ['colleague-own-project', 'pm-no-project', 'pm-public-project'];
    }

    /**
     * @return array<string>
     */
    private function hidden(): array
    {
        return array_values(array_diff(array_keys($this->entries), $this->visible()));
    }

    /**
     * @param  array<string>  $keys
     * @return array<string>
     */
    private function ids(array $keys): array
    {
        return collect($keys)->map(fn (string $key): string => $this->entries[$key]->getKey())->sort()->values()->all();
    }

    /**
     * @return array<string, string>
     */
    private function range(): array
    {
        return [
            'start' => Carbon::now()->subDay()->toIso8601ZuluString(),
            'end' => Carbon::now()->toIso8601ZuluString(),
        ];
    }

    public function test_role_has_employee_permissions_plus_viewing_time_entries_of_projects(): void
    {
        $this->assertEqualsCanonicalizing(
            [...PermissionStore::permissionsForRole(Role::Employee->value), 'time-entries:view:projects'],
            PermissionStore::permissionsForRole(Role::ProjectManager->value)
        );
    }

    public function test_role_can_manage_tasks_if_employees_can_manage_tasks(): void
    {
        $permissionStore = app(PermissionStore::class);
        $this->assertFalse($permissionStore->userHas($this->organization, $this->user, 'tasks:create'));

        $this->organization->update(['employees_can_manage_tasks' => true]);
        $permissionStore->clear();

        $this->assertTrue($permissionStore->userHas($this->organization, $this->user, 'tasks:create'));
    }

    public function test_index_returns_own_entries_and_entries_on_own_projects_only(): void
    {
        Passport::actingAs($this->user);

        $response = $this->getJson(route('api.v1.time-entries.index', [$this->organization->getKey()]));

        $this->assertResponseCode($response, 200);
        $this->assertSame($this->ids($this->visible()), collect($response->json('data'))->pluck('id')->sort()->values()->all());
        $response->assertJsonPath('meta.total', 3);
    }

    public function test_index_with_member_filter_returns_only_entries_of_that_member_on_own_projects(): void
    {
        Passport::actingAs($this->user);

        $response = $this->getJson(route('api.v1.time-entries.index', [
            $this->organization->getKey(),
            'member_id' => $this->colleague->getKey(),
        ]));

        $this->assertResponseCode($response, 200);
        $this->assertSame($this->ids(['colleague-own-project']), collect($response->json('data'))->pluck('id')->all());
    }

    public function test_index_with_project_filter_for_other_project_returns_nothing(): void
    {
        Passport::actingAs($this->user);

        $response = $this->getJson(route('api.v1.time-entries.index', [
            $this->organization->getKey(),
            'project_ids' => [$this->otherProject->getKey(), $this->publicProject->getKey()],
            'member_ids' => [$this->colleague->getKey(), $this->stranger->getKey()],
        ]));

        $this->assertResponseCode($response, 200);
        $response->assertJsonCount(0, 'data');
    }

    public function test_aggregate_counts_only_visible_entries(): void
    {
        Passport::actingAs($this->user);

        $response = $this->getJson(route('api.v1.time-entries.aggregate', [
            $this->organization->getKey(),
            'group' => TimeEntryAggregationType::Description->value,
        ]));

        $this->assertResponseCode($response, 200);
        $response->assertJsonPath('data.seconds', 3 * 60);
        $this->assertEqualsCanonicalizing($this->visible(), collect($response->json('data.grouped_data'))->pluck('key')->all());
    }

    public function test_aggregate_with_member_filter_counts_only_entries_on_own_projects(): void
    {
        Passport::actingAs($this->user);

        $response = $this->getJson(route('api.v1.time-entries.aggregate', [
            $this->organization->getKey(),
            'member_id' => $this->stranger->getKey(),
        ]));

        $this->assertResponseCode($response, 200);
        $response->assertJsonPath('data.seconds', 0);
    }

    public function test_aggregate_hides_cost_if_employees_can_not_see_billable_rates(): void
    {
        Passport::actingAs($this->user);

        $response = $this->getJson(route('api.v1.time-entries.aggregate', [$this->organization->getKey()]));

        $this->assertResponseCode($response, 200);
        $response->assertJsonPath('data.cost', null);
    }

    public function test_aggregate_shows_cost_if_employees_can_see_billable_rates(): void
    {
        $this->organization->update(['employees_can_see_billable_rates' => true]);
        Passport::actingAs($this->user);

        $response = $this->getJson(route('api.v1.time-entries.aggregate', [$this->organization->getKey()]));

        $this->assertResponseCode($response, 200);
        $this->assertIsInt($response->json('data.cost'));
    }

    public function test_index_export_contains_only_visible_entries(): void
    {
        $this->actAsOrganizationWithSubscription();
        Passport::actingAs($this->user);

        $response = $this->getJson(route('api.v1.time-entries.index-export', [
            $this->organization->getKey(),
            'format' => ExportFormat::PDF->value,
            'debug' => 'true',
            ...$this->range(),
        ]));

        $this->assertResponseCode($response, 200);
        $html = $response->json('html');
        foreach ($this->visible() as $description) {
            $this->assertStringContainsString($description, $html);
        }
        foreach ($this->hidden() as $description) {
            $this->assertStringNotContainsString($description, $html);
        }
    }

    public function test_aggregate_export_contains_only_visible_entries(): void
    {
        $this->actAsOrganizationWithSubscription();
        Passport::actingAs($this->user);

        $response = $this->getJson(route('api.v1.time-entries.aggregate-export', [
            $this->organization->getKey(),
            'format' => ExportFormat::PDF->value,
            'group' => TimeEntryAggregationType::Description->value,
            'sub_group' => TimeEntryAggregationType::Project->value,
            'history_group' => TimeEntryAggregationTypeInterval::Day->value,
            'debug' => 'true',
            ...$this->range(),
        ]));

        $this->assertResponseCode($response, 200);
        $html = $response->json('html');
        foreach ($this->visible() as $description) {
            $this->assertStringContainsString($description, $html);
        }
        foreach ($this->hidden() as $description) {
            $this->assertStringNotContainsString($description, $html);
        }
    }

    public function test_can_not_update_entries_of_others_on_own_projects(): void
    {
        Passport::actingAs($this->user);

        $response = $this->putJson(route('api.v1.time-entries.update', [
            $this->organization->getKey(),
            $this->entries['colleague-own-project']->getKey(),
        ]), [
            'description' => 'changed',
        ]);

        $response->assertForbidden();
        $this->assertSame('colleague-own-project', $this->entries['colleague-own-project']->refresh()->description);
    }

    public function test_can_not_update_multiple_entries_of_others_on_own_projects(): void
    {
        Passport::actingAs($this->user);

        $response = $this->patchJson(route('api.v1.time-entries.update-multiple', [$this->organization->getKey()]), [
            'ids' => [$this->entries['colleague-own-project']->getKey()],
            'changes' => ['description' => 'changed'],
        ]);

        $this->assertResponseCode($response, 200);
        $response->assertJsonPath('error', [$this->entries['colleague-own-project']->getKey()]);
        $this->assertSame('colleague-own-project', $this->entries['colleague-own-project']->refresh()->description);
    }

    public function test_can_not_delete_entries_of_others_on_own_projects(): void
    {
        Passport::actingAs($this->user);

        $response = $this->deleteJson(route('api.v1.time-entries.destroy', [
            $this->organization->getKey(),
            $this->entries['colleague-own-project']->getKey(),
        ]));
        $responseMultiple = $this->deleteJson(route('api.v1.time-entries.destroy-multiple', [
            $this->organization->getKey(),
            'ids' => [$this->entries['colleague-own-project']->getKey()],
        ]));

        $response->assertForbidden();
        $this->assertResponseCode($responseMultiple, 200);
        $responseMultiple->assertJsonPath('error', [$this->entries['colleague-own-project']->getKey()]);
        $this->assertDatabaseHas(TimeEntry::class, ['id' => $this->entries['colleague-own-project']->getKey()]);
    }

    public function test_can_not_create_entries_for_others(): void
    {
        Passport::actingAs($this->user);

        $response = $this->postJson(route('api.v1.time-entries.store', [$this->organization->getKey()]), [
            'member_id' => $this->colleague->getKey(),
            'project_id' => $this->ownProject->getKey(),
            'start' => Carbon::now()->subHour()->toIso8601ZuluString(),
            'end' => Carbon::now()->toIso8601ZuluString(),
            'billable' => false,
        ]);

        $response->assertForbidden();
    }

    public function test_member_index_returns_self_and_members_of_own_projects(): void
    {
        Passport::actingAs($this->user);

        $response = $this->getJson(route('api.v1.members.index', [$this->organization->getKey()]));

        $this->assertResponseCode($response, 200);
        $this->assertEqualsCanonicalizing(
            [$this->projectManager->getKey(), $this->colleague->getKey()],
            collect($response->json('data'))->pluck('id')->all()
        );
        $this->assertSame([null, null], collect($response->json('data'))->pluck('billable_rate')->all());
    }

    public function test_member_index_shows_billable_rates_if_employees_can_see_billable_rates(): void
    {
        $this->organization->update(['employees_can_see_billable_rates' => true]);
        $this->colleague->update(['billable_rate' => 5000]);
        Passport::actingAs($this->user);

        $response = $this->getJson(route('api.v1.members.index', [$this->organization->getKey()]));

        $this->assertResponseCode($response, 200);
        $this->assertContains(5000, collect($response->json('data'))->pluck('billable_rate')->all());
    }

    public function test_latest_team_activity_contains_only_visible_entries(): void
    {
        Passport::actingAs($this->user);

        $response = $this->getJson(route('api.v1.charts.latest-team-activity', [$this->organization->getKey()]));

        $this->assertResponseCode($response, 200);
        $this->assertEqualsCanonicalizing(
            ['colleague-own-project', 'pm-public-project'],
            collect($response->json())->pluck('description')->all()
        );
    }

    public function test_can_not_create_reports(): void
    {
        Passport::actingAs($this->user);

        $response = $this->postJson(route('api.v1.reports.store', [$this->organization->getKey()]), [
            'name' => 'Report',
            'is_public' => true,
            'properties' => [
                ...$this->range(),
                'group' => TimeEntryAggregationType::Project->value,
                'sub_group' => TimeEntryAggregationType::Task->value,
                'history_group' => TimeEntryAggregationTypeInterval::Day->value,
            ],
        ]);

        $response->assertForbidden();
    }

    public function test_employee_can_still_not_view_others_entries_or_members(): void
    {
        $data = $this->createUserWithRole(Role::Employee);
        Passport::actingAs($data->user);

        $this->getJson(route('api.v1.time-entries.index', [$data->organization->getKey()]))->assertForbidden();
        $this->getJson(route('api.v1.time-entries.aggregate', [$data->organization->getKey()]))->assertForbidden();
        $this->getJson(route('api.v1.members.index', [$data->organization->getKey()]))->assertForbidden();
        $this->getJson(route('api.v1.charts.latest-team-activity', [$data->organization->getKey()]))->assertForbidden();
    }
}
