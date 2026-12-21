<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use App\Service\BillingContract;
use App\Service\WhitelabelContract;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Middleware;
use Nwidart\Modules\Facades\Module;
use STS\FilamentImpersonate\ImpersonateManager;

class HandleInertiaRequests extends Middleware
{
    /**
     * The root template that's loaded on the first page visit.
     *
     * @see https://inertiajs.com/server-side-setup#root-template
     *
     * @var string
     */
    protected $rootView = 'app';

    /**
     * Determines the current asset version.
     *
     * @see https://inertiajs.com/asset-versioning
     */
    public function version(Request $request): ?string
    {
        // The parent hashes ASSET_URL when it is set, and that URL stays the same from release to release,
        // so open tabs would never be told to reload and would ask for chunks that no longer exist.
        $manifest = public_path('build/manifest.json');
        $manifestHash = file_exists($manifest) ? hash_file('xxh128', $manifest) : false;
        if ($manifestHash !== false) {
            return $manifestHash;
        }

        return parent::version($request);
    }

    /**
     * Defines the props that are shared by default.
     *
     * @see https://inertiajs.com/shared-data
     *
     * @return array<string, mixed>
     */
    public function share(Request $request): array
    {
        $hasBilling = Module::has('Billing') && Module::isEnabled('Billing');
        $hasInvoicing = Module::has('Invoicing') && Module::isEnabled('Invoicing');
        $hasServices = Module::has('Services') && Module::isEnabled('Services');
        $hasGoals = Module::has('Goals') && Module::isEnabled('Goals');

        /** @var BillingContract $billing */
        $billing = app(BillingContract::class);

        $currentOrganization = $request->user()?->currentOrganization;

        return array_merge(parent::share($request), [
            'has_billing_extension' => $hasBilling,
            'has_invoicing_extension' => $hasInvoicing,
            'has_services_extension' => $hasServices,
            'has_goals_extension' => $hasGoals,
            // Once prop: resolved on full page loads only, the client keeps it for the following Inertia visits
            'whitelabel' => Inertia::once(function (): array {
                /** @var WhitelabelContract $whitelabel */
                $whitelabel = app(WhitelabelContract::class);

                return [
                    'name' => $whitelabel->getName(),
                    'logo_url' => $whitelabel->getWebLogoUrl(),
                    'dark_logo_url' => $whitelabel->getDarkLogoUrl(),
                ];
            }),
            'billing' => $currentOrganization !== null ? [
                'has_subscription' => $billing->hasSubscription($currentOrganization),
                'has_trial' => $billing->hasTrial($currentOrganization),
                'trial_until' => $billing->getTrialUntil($currentOrganization)?->toIso8601ZuluString(),
                'is_blocked' => $billing->isBlocked($currentOrganization),
                'goal_limit' => $billing->getGoalLimit($currentOrganization),
                'can_use_billable_rates' => $billing->canUseBillableRates($currentOrganization),
            ] : null,
            'is_impersonating' => app(ImpersonateManager::class)->isImpersonating(),
            'flash' => [
                'message' => fn () => $request->session()->get('message'),
                'bannerText' => fn () => $request->session()->get('bannerText'),
                'bannerStyle' => fn () => $request->session()->get('bannerStyle'),
            ],
        ]);
    }
}
