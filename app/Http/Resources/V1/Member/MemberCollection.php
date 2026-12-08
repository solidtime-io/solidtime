<?php

declare(strict_types=1);

namespace App\Http\Resources\V1\Member;

use App\Models\Member;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\ResourceCollection;

class MemberCollection extends ResourceCollection
{
    public function __construct($resource, private readonly bool $showBillableRates = true)
    {
        parent::__construct($resource);
    }

    protected function collects(): ?string
    {
        return null;
    }

    /**
     * Transform the resource collection into an array.
     *
     * @return array<array<string, string|bool|int|null|array<string>>>
     */
    public function toArray(Request $request): array
    {
        return $this->collection->map(function (Member $member) use ($request): array {
            return (new MemberResource($member, $this->showBillableRates))->toArray($request);
        })->all();
    }
}
