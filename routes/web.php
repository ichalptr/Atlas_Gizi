<?php
use App\Http\Controllers\AtlasController;
use Illuminate\Support\Facades\Route;
use Inertia\Middleware;
use App\Http\Controllers\StudyController;

Route::redirect('/', '/peta');
Route::get('/kajian/{tool?}', [StudyController::class, 'index'])->name('studies');
Route::get('/roads/{z}/{x}/{y}.pbf', fn () => response()->noContent())->whereNumber(['x','y','z']);
Route::get('/plans/{plan}', [AtlasController::class, 'payload'])->whereNumber('plan');
Route::middleware(Middleware::class)->group(function () {
    Route::post('/plans', [AtlasController::class, 'store'])->middleware('throttle:12,1');
    Route::get('/{section}', [AtlasController::class, 'index'])
        ->whereIn('section',['peta','analisis','anggaran','wilayah','data'])->name('atlas');
});
