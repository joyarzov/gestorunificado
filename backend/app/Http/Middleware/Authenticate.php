<?php

namespace App\Http\Middleware;

use Illuminate\Auth\Middleware\Authenticate as Middleware;
use Illuminate\Http\Request;

class Authenticate extends Middleware
{
    /**
     * Esta app es 100% API (SPA + endpoints públicos): NO existe una ruta web
     * "login" a la que redirigir. Llamarla aquí hacía que cualquier petición
     * sin token válido que no pidiera JSON (navegación directa, cliente de
     * correo, favicon, etc.) reventara con "Route [login] not defined" y un
     * 500 en vez del 401 correcto — el frontend solo redirige al login ante
     * 401, así que el usuario veía "Error al cargar la correspondencia" en
     * vez de volver a iniciar sesión. Devolver null deja que Sanctum
     * responda 401 en todos los casos.
     */
    protected function redirectTo(Request $request): ?string
    {
        return null;
    }
}
