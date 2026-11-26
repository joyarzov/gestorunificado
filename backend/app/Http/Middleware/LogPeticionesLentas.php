<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;

/**
 * Deja rastro en el log de las peticiones que demoran más de 2 segundos.
 *
 * El backend corre con `php artisan serve` (servidor embebido de PHP): cada
 * petición lenta ocupa un worker y bloquea a todos los demás usuarios —
 * el síntoma en los computadores es "a veces no cargan las cosas". Con este
 * registro queda en laravel.log qué endpoint, qué usuario y cuánto demoró
 * cada bloqueo, para atacar al culpable y no adivinar.
 */
class LogPeticionesLentas
{
    /** Umbral en segundos a partir del cual se registra la petición. */
    private const UMBRAL = 2;

    public function handle(Request $request, Closure $next): Response
    {
        return $next($request);
    }

    public function terminate(Request $request, Response $response): void
    {
        $inicio = $request->server('REQUEST_TIME_FLOAT');
        if (!$inicio) {
            return;
        }

        $duracion = microtime(true) - $inicio;
        if ($duracion < self::UMBRAL) {
            return;
        }

        Log::warning('Peticion lenta', [
            'metodo'     => $request->method(),
            'uri'        => $request->getRequestUri(),
            'estado'     => $response->getStatusCode(),
            'duracion_s' => round($duracion, 1),
            'user_id'    => $request->user()?->id,
        ]);
    }
}
