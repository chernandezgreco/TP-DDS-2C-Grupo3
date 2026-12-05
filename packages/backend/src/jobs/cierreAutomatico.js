import { ProyectoService } from "../services/ProyectoService.js";

// La revisión en curso, si hay una. La comparten el temporizador de abajo y el endpoint
// administrativo que llama el workflow de GitHub: si alguno pide revisar mientras otra
// revisión sigue corriendo, recibe esa misma en vez de arrancar una segunda.
let revisionEnCurso = null;

export const revisarCierresVencidos = () => {
    if (!revisionEnCurso) {
        revisionEnCurso = (async () => {
            try {
                const resultado = await ProyectoService.cerrarVencidos();

                if (resultado.cerrados > 0) {
                    console.log(
                        `Cierre automático: ${resultado.cerrados} proyecto(s) finalizado(s).`,
                    );
                }

                for (const { proyectoId, error } of resultado.errores) {
                    console.error(
                        `No se pudo cerrar el proyecto ${proyectoId}:`,
                        error.message,
                    );
                }

                return resultado;
            } finally {
                revisionEnCurso = null;
            }
        })();
    }

    return revisionEnCurso;
};

export const iniciarCierreAutomatico = async ({
    intervaloMs = 60000,
} = {}) => {
    if (!Number.isInteger(intervaloMs) || intervaloMs < 1000) {
        throw new Error(
            "El intervalo de cierre automático debe ser de al menos 1000 ms",
        );
    }

    const revisar = async () => {
        try {
            await revisarCierresVencidos();
        } catch (error) {
            console.error(
                "Falló la revisión de cierres automáticos:",
                error.message,
            );
        }
    };

    await revisar();

    const temporizador = setInterval(revisar, intervaloMs);
    temporizador.unref();

    return () => clearInterval(temporizador);
};
