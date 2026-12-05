import {
    beforeAll,
    afterAll,
    beforeEach,
    afterEach,
    test,
    expect,
    jest,
} from "@jest/globals";
import express from "express";
import adicionales from "../../src/routes/Adicionales.js";
import { manejarErrores } from "../../src/middlewares/manejarErrores.js";
import { ProyectoService } from "../../src/services/ProyectoService.js";

const adminKey = "clave-administrativa-solo-para-tests-123456";
const claveAnterior = process.env.ADMIN_API_KEY;
let server, url, cerrarVencidos;

const revisar = (headers = {}) =>
    fetch(url + "/api/admin/cierres-automaticos", { method: "POST", headers });

beforeAll(async () => {
    process.env.ADMIN_API_KEY = adminKey;
    const app = express();
    app.use(express.json());
    app.use("/api", adicionales);
    app.use(manejarErrores);
    await new Promise((resolve) => {
        server = app.listen(0, resolve);
    });
    url = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
    if (claveAnterior === undefined) delete process.env.ADMIN_API_KEY;
    else process.env.ADMIN_API_KEY = claveAnterior;
    await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => {
    cerrarVencidos = jest
        .spyOn(ProyectoService, "cerrarVencidos")
        .mockResolvedValue({ cerrados: 0, errores: [] });
    jest.spyOn(console, "log").mockImplementation(() => {});
    jest.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => jest.restoreAllMocks());

test("sin la clave administrativa no revisa", async () => {
    const respuesta = await revisar();

    expect(respuesta.status).toBe(401);
    expect(cerrarVencidos).not.toHaveBeenCalled();
});

test("con una clave equivocada no revisa", async () => {
    const respuesta = await revisar({
        Authorization: "Bearer " + "x".repeat(adminKey.length),
    });

    expect(respuesta.status).toBe(401);
    expect(cerrarVencidos).not.toHaveBeenCalled();
});

test("con la clave revisa y devuelve cuántos cerró y qué falló", async () => {
    cerrarVencidos.mockResolvedValueOnce({
        cerrados: 2,
        errores: [
            { proyectoId: "proyecto-1", error: new Error("Documento inválido") },
        ],
    });

    const respuesta = await revisar({ Authorization: "Bearer " + adminKey });

    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual({
        cerrados: 2,
        errores: [{ proyectoId: "proyecto-1", error: "Documento inválido" }],
    });
});

test("dos pedidos simultáneos comparten una sola revisión", async () => {
    let terminar;
    cerrarVencidos.mockImplementationOnce(
        () =>
            new Promise((resolve) => {
                terminar = resolve;
            }),
    );

    const headers = { Authorization: "Bearer " + adminKey };
    const primero = revisar(headers);
    const segundo = revisar(headers);

    await new Promise((resolve) => setTimeout(resolve, 100));
    terminar({ cerrados: 1, errores: [] });

    const respuestas = await Promise.all([primero, segundo]);

    expect(cerrarVencidos).toHaveBeenCalledTimes(1);
    for (const respuesta of respuestas) {
        expect(respuesta.status).toBe(200);
        expect(await respuesta.json()).toEqual({ cerrados: 1, errores: [] });
    }
});

test("si la revisión falla responde error y la próxima vuelve a intentar", async () => {
    cerrarVencidos.mockRejectedValueOnce(new Error("Mongo no disponible"));
    const headers = { Authorization: "Bearer " + adminKey };

    const fallida = await revisar(headers);
    const siguiente = await revisar(headers);

    expect(fallida.status).toBeGreaterThanOrEqual(500);
    expect(siguiente.status).toBe(200);
    expect(cerrarVencidos).toHaveBeenCalledTimes(2);
});
