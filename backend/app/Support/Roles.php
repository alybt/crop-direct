<?php

namespace App\Support;

/** Shared role boundaries for delegated assistants. */
class Roles
{
    public const ADMIN = 'admin';
    public const ASSISTANT = 'assistant';

    /** Roles accepted when an admin creates or edits an account. */
    public const ALL = ['admin', 'assistant', 'manager', 'buyer', 'business_owner'];

    /** Roles that assistants may not edit or review. */
    public const PROTECTED = [self::ADMIN, self::ASSISTANT];

    public static function isAdmin(?string $role): bool
    {
        return $role === self::ADMIN;
    }

    public static function isAssistant(?string $role): bool
    {
        return $role === self::ASSISTANT;
    }

    public static function isProtected(?string $role): bool
    {
        return in_array($role, self::PROTECTED, true);
    }
}
