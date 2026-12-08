import type { Role } from '@/types/jetstream';
import { getCurrentRole } from '@/utils/useUser';

// Employees and project managers see billable rates only if the organization allows it
export function canSeeBillableRates(employeesCanSeeBillableRates: boolean | undefined) {
    const role = getCurrentRole();
    return !(role === 'employee' || role === 'project_manager') || !!employeesCanSeeBillableRates;
}

export function filterRoles(roles: Role[]) {
    return roles.filter(function (role) {
        return role.key !== 'placeholder' && role.key !== 'owner';
    });
}
