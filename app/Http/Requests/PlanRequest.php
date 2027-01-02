<?php

namespace App\Http\Requests;

use App\Support\AtlasPlans;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

class PlanRequest extends FormRequest
{
    public function rules(): array
    {
        $policy = AtlasPlans::policy();
        $network = empty($this->input('transfers'));
        $max = $network ? $policy['max'] : ['direct'=>30, 'radius'=>10, 'supplyMax'=>200, 'estimate'=>10000];
        return [
            'name' => 'required|string|max:80|not_in:Rencana awal',
            'sat' => 'required|integer|between:1,1000000',
            'hub' => 'required|integer|between:1,1000000',
            'economy' => 'sometimes|array:discount,delivery,fixed',
            'economy.discount' => 'numeric|between:0,100',
            'economy.delivery' => 'integer|between:0,1000000',
            'economy.fixed' => 'integer|between:0,1000000000',
            'depot' => 'nullable|integer|between:1,1000000',
            'profile' => 'required|in:Seimbang,Pemerataan,Cakupan,Kustom',
            'custom' => 'exclude_unless:profile,Kustom|required|array|list|size:3',
            'custom.*' => 'integer|between:0,100',
            'transfers' => 'present|array|list|max:80',
            'transfers.*' => ['string','distinct','max:5000','regex:/^\d{8}(\|\d{8})*$/'],
            'config' => 'sometimes|array:centralCapacity,direct,radius,supplyMax,estimate'.($network ? '' : ',spacing'),
            'config.centralCapacity' => $network
                ? 'integer|in:'.implode(',', $policy['capacities'])
                : 'integer|between:2500,3000',
            'config.direct' => 'numeric|between:0.1,'.$max['direct'],
            'config.radius' => 'numeric|between:0.1,'.$max['radius'],
            'config.supplyMax' => 'numeric|between:0.1,'.$max['supplyMax'],
            'config.estimate' => 'integer|between:1,'.$max['estimate'],
            'config.spacing' => 'numeric|between:0,10',
            'rates' => 'sometimes|array|list|max:500',
            'rates.*' => 'array:kab,district,sat,log',
            'rates.*.kab' => 'required|string|max:100',
            'rates.*.district' => 'present|nullable|string|max:100',
            'rates.*.sat' => 'present|nullable|integer|between:1,1000000',
            'log' => 'sometimes|array:mode,days,trips,kgTrip,kgPer100,road,sea,air,drone,plusRoad,maintenance',
            'rates.*.log' => 'present|nullable|array:mode,days,trips,kgTrip,kgPer100,road,sea,air,drone,plusRoad,maintenance',
        ];
    }

    public function after(): array
    {
        return [function (Validator $v) {
            if ($v->errors()->isNotEmpty()) return;
            $s = $v->validated();
            if ($s['profile'] === 'Kustom' && !array_sum($s['custom'])) {
                $v->errors()->add('custom', 'Pilih sedikitnya satu indikator prioritas.');
            }
            $regions = [];
            foreach ($s['rates'] ?? [] as $r) {
                $key = json_encode([$r['kab'], $r['district']]);
                if (isset($regions[$key])) $v->errors()->add('rates', 'Tarif wilayah ganda.');
                $regions[$key] = true;
            }
            // Validate whole freight records, including nullable fields. The planner expects JSON numbers.
            $logs = array_column($s['rates'] ?? [], 'log');
            $logs[] = $s['log'] ?? null;
            foreach (array_filter($logs, fn($log) => $log !== null) as $log) {
                $valid = in_array($log['mode'] ?? null, ['auto','road','sea','air','drone'], true)
                    && is_bool($log['plusRoad'] ?? null);
                foreach (['days'=>31,'trips'=>100,'road'=>100000000,'sea'=>1000000,'air'=>1000000,
                    'drone'=>1000000,'maintenance'=>1000000000,'kgPer100'=>100,'kgTrip'=>10000] as $key=>$max) {
                    if (!array_key_exists($key,$log)) { $valid = false; break; }
                    $v1 = $log[$key];
                    if ($v1 === null && in_array($key, ['maintenance','kgTrip'], true)) continue;
                    $valid = $valid && (is_int($v1) || (str_starts_with($key,'kg') && is_float($v1)))
                        && ($key === 'maintenance' ? $v1 >= 0 : $v1 > 0) && $v1 <= $max;
                }
                if ($valid && !$s['transfers'] && ($log['mode'] !== 'auto' || $log['plusRoad'])) {
                    $v->errors()->add('log', 'Gunakan moda otomatis sesuai rute darat dan penyeberangan.');
                    break;
                }
                if (!$valid) {
                    $v->errors()->add('log','Periksa tarif, muatan, dan frekuensi logistik.');
                    break;
                }
            }
        }];
    }

    public function settings(): array
    {
        $s = $this->validated();
        foreach (['sat','hub','depot'] as $k) if (isset($s[$k])) $s[$k] = (int)$s[$k];
        if (isset($s['config'])) $s['config'] = array_map(fn($n) => $n + 0, $s['config']);
        if (isset($s['economy'])) $s['economy'] = array_map(fn($n) => $n + 0, $s['economy']);
        if (isset($s['custom'])) $s['custom'] = array_map('intval', $s['custom']);
        foreach ($s['rates'] ?? [] as $i => $r) {
            $s['rates'][$i]['district'] = $r['district'] ?? '';
            if (isset($r['sat'])) $s['rates'][$i]['sat'] = (int)$r['sat'];
        }
        return $s;
    }
}
