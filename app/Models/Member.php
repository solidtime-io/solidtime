<?php

declare(strict_types=1);

namespace App\Models;

use App\Models\Concerns\CustomAuditable;
use App\Models\Concerns\HasUuids;
use Database\Factories\MemberFactory;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\Pivot;
use Illuminate\Support\Carbon;
use OwenIt\Auditing\Contracts\Auditable as AuditableContract;

/**
 * @property string $id
 * @property string $role
 * @property int|null $billable_rate
 * @property string $organization_id
 * @property string $user_id
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 * @property-read Organization $organization
 * @property-read User $user
 * @property-read Collection<int, ProjectMember> $projectMembers
 * @property-read Collection<int, TimeEntry> $timeEntries
 * @property-read Collection<int, Goal> $goals
 *
 * @method Builder<Member> visibleByProjectManager(?Member $member)
 * @method static MemberFactory factory()
 */
class Member extends Pivot implements AuditableContract
{
    use CustomAuditable;

    /** @use HasFactory<MemberFactory> */
    use HasFactory;

    use HasUuids;

    /**
     * The table associated with the pivot model.
     *
     * @var string
     */
    protected $table = 'members';

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }

    /**
     * @return BelongsTo<Organization, $this>
     */
    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class, 'organization_id');
    }

    /**
     * @return HasMany<TimeEntry, $this>
     */
    public function timeEntries(): HasMany
    {
        return $this->hasMany(TimeEntry::class, 'member_id');
    }

    /**
     * @return HasMany<ProjectMember, $this>
     */
    public function projectMembers(): HasMany
    {
        return $this->hasMany(ProjectMember::class, 'member_id');
    }

    /**
     * The member themself and the members of the projects the member is a project member of. No limit without a member.
     *
     * @param  Builder<Member>  $builder
     */
    public function scopeVisibleByProjectManager(Builder $builder, ?Member $member): void
    {
        if ($member === null) {
            return;
        }
        $builder->where(function (Builder $builder) use ($member): void {
            $builder->whereKey($member->getKey())
                ->orWhereIn('id', ProjectMember::query()
                    ->select('member_id')
                    ->whereIn('project_id', $member->projectMembers()->select('project_id')));
        });
    }

    /**
     * Goals whose progress counts the time entries of this member.
     *
     * @return HasMany<Goal, $this>
     */
    public function goals(): HasMany
    {
        return $this->hasMany(Goal::class, 'member_id');
    }
}
