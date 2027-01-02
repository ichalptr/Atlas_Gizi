<?php

namespace App\Http\Controllers;

use App\Support\AtlasPlans;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class StudyController extends Controller
{
    private const PAGES = [
        'peta'=>'map','sppg'=>'map','rekomendasi'=>'map','prioritas'=>'map','alih'=>'map',
        'analisis'=>'analysis','parameter'=>'analysis','bobot'=>'analysis','3t'=>'analysis',
        'layanan'=>'analysis','akses'=>'analysis','jarak'=>'analysis','pasokan'=>'analysis',
        'anggaran'=>'budget','tarif'=>'budget','hub'=>'budget','konsolidasi'=>'budget',
        'wilayah'=>'province','data'=>'sources',
    ];

    public function index(Request $request, string $tool = 'peta')
    {
        if (in_array($tool, ['alih', 'rekomendasi', 'hub'], true)) {
            return redirect()->route('atlas', ['section'=>'peta'] + $request->only(['plan','kab','kec']));
        }
        abort_unless(isset(self::PAGES[$tool]),404);
        $plans = DB::table('atlas_plans')->orderByDesc('id')->get(['id','name']);
        $id = $request->integer('plan') ?: AtlasPlans::primaryId();
        $plan = json_decode(AtlasPlans::payload($id), true, 512, JSON_THROW_ON_ERROR);
        $settings = $plan['settings'];
        $policy = AtlasPlans::policy();
        $network = null;
        if (isset($plan['analysis'])) {
            $a = $plan['analysis'];
            $settings['config'] = $a['config'] ?? [
                'centralCapacity' => $a['capacity'] + $policy['reserved'],
                'direct' => $a['directKm'], 'radius' => $a['satKm'], 'supplyMax' => $a['maxCargo'],
                'estimate' => $settings['config']['estimate'] ?? $policy['defaults']['estimate'],
            ];
            $regions = [];
            foreach ($plan['schools'] as $school) {
                $regions[$school['kab']][$school['kec']] = true;
            }
            $fields = array_flip(['code', 'name', 'kab', 'kec', 'pupils', 'members', 'type',
                'water', 'price', 'source', 'hostId', 'priorityDistance', 'phase', 'monthly']);
            $network = [
                'regions' => array_map('array_keys', $regions),
                'sites' => array_map(fn ($site) => array_intersect_key($site, $fields), $plan['list']),
            ];
        }
        $editor = $network && $request->boolean('panel') && in_array($tool, ['parameter','tarif','bobot'], true);
        $page = self::PAGES[$tool];
        $state = compact('tool','page','plans','id','settings','network','policy','editor');
        return view('studies.index', ['state'=>$state, 'assets'=>json_decode(
            file_get_contents(public_path('studies/manifest.json')), true, 512, JSON_THROW_ON_ERROR
        )]);
    }
}
