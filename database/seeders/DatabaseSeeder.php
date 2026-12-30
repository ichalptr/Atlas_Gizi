<?php
namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $payload = file_get_contents(storage_path('app/default.json'));
        json_decode($payload, true, 512, JSON_THROW_ON_ERROR);
        DB::table('atlas_plans')->updateOrInsert(['name'=>'Rencana awal'], [
            'payload'=>$payload, 'created_at'=>now(), 'updated_at'=>now()
        ]);
    }
}
