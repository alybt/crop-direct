<?php

namespace App\Http\Controllers;

use App\Models\YieldForecastSetting;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class YieldForecastSettingController extends Controller
{
    public function show(): JsonResponse
    {
        $setting = $this->currentSetting();

        return response()->json([
            'enabled' => $setting->enabled,
            'minimum_trend_records' => $setting->minimum_trend_records,
        ]);
    }

    public function update(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'enabled' => ['required', 'boolean'],
            'minimum_trend_records' => ['required', 'integer', 'min:3', 'max:10'],
        ]);

        $setting = $this->currentSetting();
        $setting->update($validated);

        return response()->json([
            'enabled' => $setting->enabled,
            'minimum_trend_records' => $setting->minimum_trend_records,
        ]);
    }

    private function currentSetting(): YieldForecastSetting
    {
        return YieldForecastSetting::query()->firstOrCreate(
            ['id' => 1],
            ['enabled' => true, 'minimum_trend_records' => 3],
        );
    }
}
