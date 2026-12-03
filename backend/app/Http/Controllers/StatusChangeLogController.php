<?php

namespace App\Http\Controllers;

use App\Models\StatusChangeLog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class StatusChangeLogController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $user = $request->user('sanctum');
        abort_unless($user && $user->role === 'admin', 403, 'Only administrators can view status logs.');

        $query = StatusChangeLog::with('changedBy:id,first_name,middle_name,last_name,email')
            ->orderByDesc('created_at');

        if ($request->filled('entity_type')) {
            $query->where('entity_type', $request->string('entity_type'));
        }
        if ($request->filled('entity_id')) {
            $query->where('entity_id', (int) $request->entity_id);
        }

        if ($request->has('per_page')) {
            return response()->json($query->paginate((int) $request->per_page));
        }

        return response()->json($query->limit(200)->get());
    }
}
