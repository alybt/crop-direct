<?php

namespace App\Http\Controllers;

use App\Models\Worker;
use Illuminate\Http\Request;

class WorkerController extends Controller
{
    public function index() { return response()->json(Worker::all()); }
    public function store(Request $request) {
        $validated = $request->validate(['name' => 'required|string|max:150', 'salary' => 'nullable|numeric']);
        return response()->json(Worker::create($validated), 201);
    }
    public function show(Worker $worker) { return response()->json($worker); }
    public function update(Request $request, Worker $worker) { $worker->update($request->all()); return response()->json($worker); }
    public function destroy(Worker $worker) { $worker->delete(); return response()->json(null, 204); }
}

?>