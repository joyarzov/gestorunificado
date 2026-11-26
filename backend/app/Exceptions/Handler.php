<?php

namespace App\Exceptions;

use Illuminate\Auth\AuthenticationException;
use Illuminate\Foundation\Exceptions\Handler as ExceptionHandler;
use Throwable;

class Handler extends ExceptionHandler
{
    /**
     * The list of the inputs that are never flashed to the session on validation exceptions.
     */
    protected $dontFlash = [
        'current_password',
        'password',
        'password_confirmation',
    ];

    /**
     * App 100% API: no existe ruta web "login" a la que redirigir. El handler
     * del framework, para peticiones que no piden JSON, llama route('login')
     * y revienta con 500 "Route [login] not defined" (mismo bug que tenía el
     * middleware Authenticate). Aquí el 401 se responde SIEMPRE — en JSON o
     * texto plano según lo que pida el cliente — para que cualquier sesión
     * vencida se maneje como corresponde, no como error de servidor.
     */
    protected function unauthenticated($request, AuthenticationException $exception)
    {
        return $this->shouldReturnJson($request, $exception)
            ? response()->json(['message' => $exception->getMessage()], 401)
            : response($exception->getMessage() ?: 'Unauthenticated.', 401);
    }

    /**
     * Register the exception handling callbacks for the application.
     */
    public function register(): void
    {
        $this->reportable(function (Throwable $e) {
            //
        });
    }
}
