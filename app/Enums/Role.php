<?php

declare(strict_types=1);

namespace App\Enums;

use Datomatic\LaravelEnumHelper\LaravelEnumHelper;

enum Role: string
{
    use LaravelEnumHelper;

    case Owner = 'owner';
    case Admin = 'admin';
    case Manager = 'manager';
    case ProjectManager = 'project_manager';
    case Employee = 'employee';
    case Placeholder = 'placeholder';

    /**
     * Whether the organization settings for employees (billable rates, task management) apply to this role.
     */
    public static function followsEmployeeSettings(string $role): bool
    {
        return $role === self::Employee->value || $role === self::ProjectManager->value;
    }
}
