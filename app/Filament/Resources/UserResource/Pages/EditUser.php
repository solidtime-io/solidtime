<?php

declare(strict_types=1);

namespace App\Filament\Resources\UserResource\Pages;

use App\Filament\Resources\UserResource;
use App\Filament\Resources\UserResource\Actions\DeleteUser;
use App\Mail\AuthEmailChangedMail;
use App\Models\User;
use Filament\Resources\Pages\EditRecord;
use Illuminate\Support\Facades\Mail;
use STS\FilamentImpersonate\Actions\Impersonate;

class EditUser extends EditRecord
{
    protected static string $resource = UserResource::class;

    private ?string $emailBeforeSave = null;

    protected function beforeSave(): void
    {
        /** @var User $user */
        $user = $this->getRecord();
        $this->emailBeforeSave = $user->email;
    }

    protected function afterSave(): void
    {
        /** @var User $user */
        $user = $this->getRecord();

        // Placeholder users can't log in, so there is no account to warn about
        if ($this->emailBeforeSave !== null && $this->emailBeforeSave !== $user->email && ! $user->is_placeholder) {
            Mail::to($this->emailBeforeSave)->queue(new AuthEmailChangedMail($user->email));
        }
    }

    protected function getHeaderActions(): array
    {
        return [
            Impersonate::make()->record($this->getRecord()),
            DeleteUser::make(),
        ];
    }
}
