<?php

use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return redirect('/login.php');
});

Route::get('/login', function () {
    return redirect('/login.php');
});
