@component('mail::message')

{{ __('A new API token ":token" was created for your account.', ['token' => $tokenName]) }}

{{ __('If you did not create this token, revoke it and any other API tokens you don\'t recognize in your profile, log out your other sessions under "Sessions", and change your password.') }}

@component('mail::button', ['url' => $profileUrl])
    {{ __('Go to your profile') }}
@endcomponent

@endcomponent
