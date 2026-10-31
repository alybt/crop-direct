<?php

namespace App\Http\Controllers;

use App\Models\Chat;
use Illuminate\Http\Request;

class ChatController extends Controller
{
    public function index() { return response()->json(Chat::all()); }
    public function store(Request $request) {
        $validated = $request->validate([
            'from_id' => 'required|exists:users,id',
            'to_id' => 'required|exists:users,id',
            'messages' => 'required|string',
            'time_stamp' => 'nullable|date',
            'seen' => 'nullable|boolean',
            'status' => 'nullable|string|max:50'
        ]);
        return response()->json(Chat::create($validated), 201);
    }
    public function show(Chat $chat) { return response()->json($chat); }
    public function update(Request $request, Chat $chat) { $chat->update($request->all()); return response()->json($chat); }
    public function destroy(Chat $chat) { $chat->delete(); return response()->json(null, 204); }
}

?>