<?php

namespace App\Http\Controllers;

use App\Models\Chat;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ChatController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Chat::with(['sender', 'receiver']);

        if ($request->filled('user_id')) {
            $userId = (int) $request->user_id;
            $query->where(function ($q) use ($userId) {
                $q->where('from_id', $userId)->orWhere('to_id', $userId);
            });
        }

        if ($request->filled('from_id')) {
            $query->where('from_id', $request->from_id);
        }

        if ($request->filled('to_id')) {
            $query->where('to_id', $request->to_id);
        }

        if ($request->has('seen')) {
            $query->where('seen', $request->boolean('seen'));
        }

        if ($request->filled('status')) {
            $query->where('status', $request->status);
        }

        if ($request->has('per_page')) {
            return response()->json($query->orderBy('time_stamp', 'desc')->paginate((int) $request->per_page));
        }

        return response()->json($query->orderBy('time_stamp', 'asc')->get());
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'from_id' => 'required|exists:users,id',
            'to_id' => 'required|exists:users,id|different:from_id',
            'messages' => 'required|string',
            'time_stamp' => 'nullable|date',
            'seen' => 'nullable|boolean',
            'status' => 'nullable|string|max:50',
        ]);

        if (empty($validated['time_stamp'])) {
            $validated['time_stamp'] = now();
        }

        if (!isset($validated['seen'])) {
            $validated['seen'] = false;
        }

        $chat = Chat::create($validated);

        return response()->json($chat->load(['sender', 'receiver']), 201);
    }

    public function show(Chat $chat): JsonResponse
    {
        return response()->json($chat->load(['sender', 'receiver']));
    }

    public function update(Request $request, Chat $chat): JsonResponse
    {
        $validated = $request->validate([
            'from_id' => 'sometimes|required|exists:users,id',
            'to_id' => 'sometimes|required|exists:users,id',
            'messages' => 'sometimes|required|string',
            'time_stamp' => 'nullable|date',
            'seen' => 'nullable|boolean',
            'status' => 'nullable|string|max:50',
        ]);

        $chat->update($validated);

        return response()->json($chat->load(['sender', 'receiver']));
    }

    public function destroy(Chat $chat): JsonResponse
    {
        $chat->delete();

        return response()->json(null, 204);
    }

    public function conversation(Request $request, int $userOne, int $userTwo): JsonResponse
    {
        $messages = Chat::with(['sender', 'receiver'])
            ->where(function ($q) use ($userOne, $userTwo) {
                $q->where('from_id', $userOne)->where('to_id', $userTwo);
            })
            ->orWhere(function ($q) use ($userOne, $userTwo) {
                $q->where('from_id', $userTwo)->where('to_id', $userOne);
            })
            ->orderBy('time_stamp', 'asc')
            ->get();

        return response()->json($messages);
    }

    public function markAsSeen(Request $request, int $fromId, int $toId): JsonResponse
    {
        $updated = Chat::where('from_id', $fromId)
            ->where('to_id', $toId)
            ->where('seen', false)
            ->update(['seen' => true]);

        return response()->json(['message' => "Marked {$updated} messages as seen."]);
    }
}
