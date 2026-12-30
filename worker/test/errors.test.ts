import { describe, it, expect } from 'vitest';
import { errMsg } from '../src/errors';

describe('errMsg: mensaje legible de cualquier valor capturado', () => {
    it('extrae el message de un Error', () => {
        expect(errMsg(new Error('fallo de red'))).toBe('fallo de red');
    });

    it('devuelve strings tal cual', () => {
        expect(errMsg('error directo')).toBe('error directo');
    });

    it('lee .message de objetos planos', () => {
        expect(errMsg({ message: 'respuesta 500' })).toBe('respuesta 500');
        expect(errMsg({ message: 42 })).toBe('42');
    });

    it('cae a String() para valores sin message', () => {
        expect(errMsg(null)).toBe('null');
        expect(errMsg(undefined)).toBe('undefined');
        expect(errMsg(123)).toBe('123');
        expect(errMsg({ code: 'X' })).toBe('[object Object]');
    });
});
