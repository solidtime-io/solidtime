<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Models\Member;
use App\Models\Organization;
use App\Service\BillingContract;
use App\Service\PermissionStore;
use Illuminate\Auth\Access\AuthorizationException;

class Controller extends \App\Http\Controllers\Controller
{
    public function __construct(
        protected PermissionStore $permissionStore,
    ) {}

    /**
     * @throws AuthorizationException
     */
    protected function checkPermission(Organization $organization, string $permission): void
    {
        if (! $this->permissionStore->has($organization, $permission)) {
            throw new AuthorizationException;
        }
    }

    /**
     * @param  array<string>  $permissions
     *
     * @throws AuthorizationException
     */
    protected function checkAnyPermission(Organization $organization, array $permissions): void
    {
        foreach ($permissions as $permission) {
            if ($this->permissionStore->has($organization, $permission)) {
                return;
            }
        }
        throw new AuthorizationException;
    }

    /**
     * For data a user may see in full with $permission, or limited to their projects with `time-entries:view:projects`.
     * Returns the member whose projects limit the data, or null if it is not limited.
     *
     * @throws AuthorizationException
     */
    protected function projectManagerScope(Organization $organization, string $permission): ?Member
    {
        if ($this->hasPermission($organization, $permission)) {
            return null;
        }
        $this->checkPermission($organization, 'time-entries:view:projects');

        return $this->member($organization);
    }

    protected function hasPermission(Organization $organization, string $permission): bool
    {
        return $this->permissionStore->has($organization, $permission);
    }

    protected function canAccessPremiumFeatures(Organization $organization): bool
    {
        return app(BillingContract::class)->hasSubscription($organization) || app(BillingContract::class)->hasTrial($organization);
    }

    protected function canUseBillableRates(Organization $organization): bool
    {
        return app(BillingContract::class)->canUseBillableRates($organization);
    }
}
