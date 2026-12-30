<?php

namespace App\Http\Controllers;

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
        $id = $request->integer('plan') ?: $plans->last()?->id;
        $payload = DB::table('atlas_plans')->where('id',$id)->value('payload');
        abort_unless($payload,404);
        $settings = json_decode($payload, true, 512, JSON_THROW_ON_ERROR)['settings'];
        $page = self::PAGES[$tool];
        $state = compact('tool','page','plans','id','settings');
        return view('studies.index', ['state'=>$state, 'assets'=>json_decode(
            file_get_contents(public_path('studies/manifest.json')), true, 512, JSON_THROW_ON_ERROR
        )]);
    }
}
