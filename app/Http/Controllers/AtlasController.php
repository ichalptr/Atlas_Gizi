<?php
namespace App\Http\Controllers;

use Illuminate\Http\Request;
use App\Http\Requests\PlanRequest;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Symfony\Component\Process\Process;

class AtlasController extends Controller
{
    public function index(Request $request, string $section)
    {
        $plans = DB::table('atlas_plans')->orderByDesc('id')->get(['id','name']);
        $id = $request->integer('plan') ?: $plans->last()?->id;
        abort_unless($plans->contains('id', $id), 404);
        return Inertia::render('Atlas', ['section'=>$section,'plans'=>$plans,'id'=>$id]);
    }

    public function payload(int $plan)
    {
        $json = DB::table('atlas_plans')->where('id', $plan)->value('payload');
        abort_unless($json, 404);
        // Keep the original immutable. Projections are prepared offline for the exact snapshot.
        $projection = storage_path('app/private/verified-v2/'.hash('sha256', $json).'.json');
        if (!request()->boolean('original') && is_file($projection)) {
            $json = file_get_contents($projection);
        }
        return response($json, 200, ['Content-Type'=>'application/json','Cache-Control'=>'private, no-cache'])
            ->setEtag(hash('sha256', $json));
    }

    public function store(PlanRequest $request)
    {
        $input = $request->settings();
        $env = [];
        foreach (['SystemRoot','PATH','TEMP','TMP','USERPROFILE','LOCALAPPDATA','APPDATA','SystemDrive','WINDIR'] as $key) {
            if (getenv($key) !== false) $env[$key] = getenv($key);
        }
        $process = new Process(['node',base_path('planner/generate.cjs'),'--json'],base_path(),$env);
        $process->setInput(json_encode($input, JSON_THROW_ON_ERROR))->setTimeout(90);
        $process->run();
        if (!$process->isSuccessful()) {
            logger()->error('Penghitungan Atlas', ['error'=>$process->getErrorOutput()]);
            throw ValidationException::withMessages(['plan'=>'Rencana gagal dihitung. Periksa parameter dan pilihan alih layanan.']);
        }
        $payload = $process->getOutput();
        $plan = json_decode($payload, true, 512, JSON_THROW_ON_ERROR);
        $active = $plan['verification']['active'] ?? 0;
        abort_unless($active > 0 && count($plan['schools']) === $active, 500);
        $id = DB::table('atlas_plans')->insertGetId([
            'name'=>$input['name'], 'payload'=>$payload, 'created_at'=>now(), 'updated_at'=>now(),
        ]);
        if ($request->expectsJson() && !$request->header('X-Inertia')) {
            return response()->json(['id'=>$id,'totals'=>$plan['totals']],201);
        }
        return redirect()->route('atlas', ['section'=>'peta','plan'=>$id]);
    }
}
