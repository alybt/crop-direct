<?php

namespace App\Http\Controllers;

use App\Models\AppNotification;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AppNotificationController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $q = AppNotification::query()->with('creator:id,first_name,middle_name,last_name,email');
        if ($this->isStaff($user) && $request->boolean('all')) {
            // staff can view all
        } else {
            $q->where(function ($qq) use ($user) {
                $qq->whereNull('user_id')->orWhere('user_id', $user->id);
            });
        }
        if ($request->filled('unread')) $q->whereNull('read_at');
        $q->orderByDesc('created_at');
        return $request->has('per_page') ? response()->json($q->paginate((int) $request->per_page)) : response()->json($q->limit(100)->get());
    }

    public function store(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless($this->isStaff($user), 403, 'Staff access required.');
        $data = $request->validate([
            'user_id' => ['nullable', 'integer', 'exists:users,id'],
            'type' => ['required', 'string', 'max:80'],
            'title' => ['required', 'string', 'max:255'],
            'body' => ['nullable', 'string'],
            'data' => ['nullable', 'array'],
        ]);
        $data['created_by'] = $user->id;
        $n = AppNotification::create($data);
        return response()->json($n, 201);
    }

    public function markRead(Request $request, AppNotification $appNotification): JsonResponse
    {
        $user = $request->user();
        abort_unless($appNotification->user_id === null || $appNotification->user_id === $user->id || $this->isStaff($user), 403);
        if ($appNotification->user_id === $user->id || $appNotification->user_id === null) {
            $appNotification->update(['read_at' => now()]);
        }
        return response()->json($appNotification->fresh());
    }

    public function destroy(Request $request, AppNotification $appNotification): JsonResponse
    {
        abort_unless($this->isStaff($request->user()), 403, 'Staff access required.');
        $appNotification->delete();
        return response()->json(null, 204);
    }

    private function isStaff($user): bool
    {
        return $user && ($user->role === 'admin' || $user->role === 'assistant' || (method_exists($user, 'hasApprovedRole') && ($user->hasApprovedRole('admin') || $user->hasApprovedRole('assistant'))));
    }
}
