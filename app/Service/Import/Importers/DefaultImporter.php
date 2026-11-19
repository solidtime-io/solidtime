<?php

declare(strict_types=1);

namespace App\Service\Import\Importers;

use App\Models\Client;
use App\Models\Member;
use App\Models\Organization;
use App\Models\OrganizationInvitation;
use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\Tag;
use App\Models\Task;
use App\Models\TimeEntry;
use App\Models\User;
use App\Service\BillableRateService;
use App\Service\ColorService;
use App\Service\Import\ImportDatabaseHelper;
use App\Service\Import\TimeEntryDeduplicator;
use App\Service\TimezoneService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Override;

abstract class DefaultImporter implements ImporterContract
{
    protected const TASK_NAME_MAX_LENGTH = 500;

    protected Organization $organization;

    /**
     * @var ImportDatabaseHelper<User>
     */
    protected ImportDatabaseHelper $userImportHelper;

    /**
     * @var ImportDatabaseHelper<Member>
     */
    protected ImportDatabaseHelper $memberImportHelper;

    /**
     * @var ImportDatabaseHelper<Project>
     */
    protected ImportDatabaseHelper $projectImportHelper;

    /**
     * @var ImportDatabaseHelper<Tag>
     */
    protected ImportDatabaseHelper $tagImportHelper;

    /**
     * @var ImportDatabaseHelper<Client>
     */
    protected ImportDatabaseHelper $clientImportHelper;

    /**
     * @var ImportDatabaseHelper<Task>
     */
    protected ImportDatabaseHelper $taskImportHelper;

    protected int $timeEntriesCreated;

    protected int $timeEntriesSkipped;

    protected TimeEntryDeduplicator $timeEntryDeduplicator;

    protected ColorService $colorService;

    protected TimezoneService $timezoneService;

    /**
     * @var ImportDatabaseHelper<ProjectMember>
     */
    protected ImportDatabaseHelper $projectMemberImportHelper;

    /**
     * @var ImportDatabaseHelper<OrganizationInvitation>
     */
    protected ImportDatabaseHelper $organizationInvitationsImportHelper;

    protected BillableRateService $billableRateService;

    /**
     * Organizations that can not use billable rates import everything without billable flags and rates
     */
    protected bool $canUseBillableRates;

    public function init(Organization $organization): void
    {
        $this->organization = $organization;
        $this->billableRateService = app(BillableRateService::class);
        $this->canUseBillableRates = $this->billableRateService->canUseBillableRates($organization);
        $this->userImportHelper = new ImportDatabaseHelper(User::class, ['email'], true, function (Builder $builder) {
            /** @var Builder<User> $builder */
            return $builder->belongsToOrganization($this->organization);
        }, null, validate: [
            'email' => [
                'required',
                'string',
                'max:255',
                'email:rfc,strict',
            ],
            'name' => [
                'required',
                'max:255',
            ],
            'timezone' => [
                'required',
                'timezone:all',
            ],
        ]);
        $this->memberImportHelper = new ImportDatabaseHelper(Member::class, ['user_id', 'organization_id'], true, function (Builder $builder) {
            /** @var Builder<Member> $builder */
            return $builder->whereBelongsTo($this->organization, 'organization');
        }, null, validate: [
            'role' => [
                'required',
                'string',
                'in:placeholder',
            ],
        ], beforeSave: function (Member $member): void {
            if (! $this->canUseBillableRates) {
                $member->billable_rate = null;
            }
        });
        $this->projectImportHelper = new ImportDatabaseHelper(Project::class, ['name', 'client_id', 'organization_id'], true, function (Builder $builder) {
            /** @var Builder<Project> $builder */
            return $builder->where('organization_id', $this->organization->id);
        }, validate: [
            'name' => [
                'required',
                'max:255',
            ],
            'is_billable' => [
                'required',
                'boolean',
            ],
            'billable_rate' => [
                'nullable',
                'integer',
                'max:2147483647',
            ],
            'client_id' => [
                'nullable',
                'string',
                'uuid',
            ],
        ], beforeSave: function (Project $project): void {
            if ($project->billable_rate === 0) {
                $project->billable_rate = null;
            }
            if (! $this->canUseBillableRates) {
                $project->is_billable = false;
                $project->billable_rate = null;
            }
        });
        $this->projectMemberImportHelper = new ImportDatabaseHelper(ProjectMember::class, ['project_id', 'member_id'], true, function (Builder $builder): Builder {
            /** @var Builder<ProjectMember> $builder */
            return $builder->whereBelongsToOrganization($this->organization);
        }, validate: [
            'billable_rate' => [
                'nullable',
                'integer',
                'max:2147483647',
            ],
        ], beforeSave: function (ProjectMember $projectMember): void {
            if ($projectMember->billable_rate === 0) {
                $projectMember->billable_rate = null;
            }
            if (! $this->canUseBillableRates) {
                $projectMember->billable_rate = null;
            }
        });
        $this->tagImportHelper = new ImportDatabaseHelper(Tag::class, ['name', 'organization_id'], true, function (Builder $builder): Builder {
            /** @var Builder<Tag> $builder */
            return $builder->where('organization_id', $this->organization->id);
        }, validate: [
            'name' => [
                'required',
                'max:255',
            ],
        ]);
        $this->clientImportHelper = new ImportDatabaseHelper(Client::class, ['name', 'organization_id'], true, function (Builder $builder): Builder {
            /** @var Builder<Client> $builder */
            return $builder->where('organization_id', $this->organization->id);
        }, validate: [
            'name' => [
                'required',
                'max:255',
            ],
        ]);
        $this->taskImportHelper = new ImportDatabaseHelper(Task::class, ['name', 'project_id', 'organization_id'], true, function (Builder $builder): Builder {
            /** @var Builder<Task> $builder */
            return $builder->where('organization_id', $this->organization->id);
        }, validate: [
            'name' => [
                'required',
                'max:500',
            ],
        ]);
        $this->organizationInvitationsImportHelper = new ImportDatabaseHelper(OrganizationInvitation::class, ['email', 'organization_id'], true, function (Builder $builder) {
            /** @var Builder<OrganizationInvitation> $builder */
            return $builder->where('organization_id', $this->organization->id);
        }, validate: [
            'email' => [
                'required',
                'email:rfc,strict',
                'max:255',
            ],
        ]);
        $this->timeEntriesCreated = 0;
        $this->timeEntriesSkipped = 0;
        $this->timeEntryDeduplicator = new TimeEntryDeduplicator($organization->getKey());
        $this->colorService = app(ColorService::class);
        $this->timezoneService = app(TimezoneService::class);
    }

    /**
     * Uses the same rule as registration and invitations, so every email the app accepts can be re-imported.
     * The value is lowercased (not trimmed), so it matches existing users exactly as stored.
     *
     * @throws ImportException
     */
    protected function validateEmail(mixed $email, string $field): string
    {
        $email = is_string($email) ? Str::lower($email) : '';
        if (Validator::make(['email' => $email], ['email' => ['required', 'email:rfc,strict']])->fails()) {
            throw new ImportException('Value of '.$field.' ("'.$email.'") is not a valid email address');
        }

        return $email;
    }

    /**
     * @throws ImportException
     */
    protected function checkTaskNameLength(string $taskName): void
    {
        if (strlen($taskName) > self::TASK_NAME_MAX_LENGTH) {
            throw new ImportException('Task name ("'.$taskName.'") is too long, maximum length is '.self::TASK_NAME_MAX_LENGTH.' characters');
        }
    }

    /**
     * @throws ImportException
     */
    protected function checkUtf8(string $data, string $fileName = 'The file'): void
    {
        if (! mb_check_encoding($data, 'UTF-8')) {
            throw new ImportException($fileName.' is not UTF-8 encoded, please export or save it as UTF-8 and try again');
        }
    }

    /**
     * Checks the file line by line, so large files are not loaded into memory at once. A line break is a single byte
     * that never occurs inside a multibyte UTF-8 character, so splitting at line breaks is safe.
     *
     * @throws ImportException
     */
    protected function checkFileUtf8(string $path, string $fileName): void
    {
        $handle = fopen($path, 'rb');
        if ($handle === false) {
            throw new ImportException('File "'.$fileName.'" can not be opened');
        }
        try {
            while (($line = fgets($handle)) !== false) {
                $this->checkUtf8($line, 'File "'.$fileName.'"');
            }
        } finally {
            fclose($handle);
        }
    }

    /**
     * Returns true if an equal time entry already exists in the organization, for example because the same data was
     * imported before. The time entry is counted as skipped and should not be saved.
     */
    protected function skipIfAlreadyExists(TimeEntry $timeEntry): bool
    {
        if ($this->timeEntryDeduplicator->claimExisting($timeEntry)) {
            $this->timeEntriesSkipped++;

            return true;
        }

        return false;
    }

    #[Override]
    public function getReport(): ReportDto
    {
        return new ReportDto(
            clientsCreated: $this->clientImportHelper->getCreatedCount(),
            projectsCreated: $this->projectImportHelper->getCreatedCount(),
            tasksCreated: $this->taskImportHelper->getCreatedCount(),
            timeEntriesCreated: $this->timeEntriesCreated,
            timeEntriesSkipped: $this->timeEntriesSkipped,
            tagsCreated: $this->tagImportHelper->getCreatedCount(),
            usersCreated: $this->userImportHelper->getCreatedCount(),
        );
    }
}
