@component('mail::message')

{{ __('The email address of your :app account was changed to :email. You will no longer receive emails about this account at this address.', ['email' => $newEmail, 'app' => $whitelabel->getName()]) }}

{{ __('If you did not make this change, contact your administrator immediately. Password reset emails are now sent to the new address.') }}

@component('mail::button', ['url' => $appUrl])
    {{ __('Go to :app', ['app' => $whitelabel->getName()]) }}
@endcomponent

@endcomponent
