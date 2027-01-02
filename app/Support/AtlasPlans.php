<?php

namespace App\Support;

use Illuminate\Support\Facades\DB;

final class AtlasPlans
{
    public static function policy(): array
    {
        return json_decode(file_get_contents(base_path('planner/network-policy.json')), true, 512, JSON_THROW_ON_ERROR);
    }

    public static function payload(int $id, bool $original = false): string
    {
        $json = DB::table('atlas_plans')->where('id', $id)->value('payload');
        abort_unless($json, 404);
        if ($original) return $json;

        $file = hash('sha256', $json).'.json';
        foreach (['network-v8', 'network-v7', 'network-v6', 'network-v5', 'network-v4', 'network-v3', 'verified-v2'] as $version) {
            $path = storage_path("app/private/$version/$file");
            if (is_file($path)) return file_get_contents($path);
        }
        return $json;
    }

    // Explicit links can still reproduce older studies, including conditional transfers.
    public static function primaryId(): int
    {
        $plans = DB::table('atlas_plans')->orderByDesc('id');
        $id = (clone $plans)->where(function ($query) {
            $query->whereJsonLength('payload->settings->transfers', 0)
                ->orWhereNull('payload->settings->transfers');
        })->value('id') ?? $plans->value('id');
        abort_unless($id, 404);

        return (int) $id;
    }
}
