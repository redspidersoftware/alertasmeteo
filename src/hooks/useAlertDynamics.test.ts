import { describe, expect, it } from 'vitest';
import { getAlertTiming } from './useAlertDynamics';

const SENT = '2026-12-28T10:00:00.000Z';
const at = (iso: string) => Date.parse(iso);

describe('getAlertTiming', () => {
  it('formatea el tiempo restante en horas y minutos', () => {
    const t = getAlertTiming(SENT, '2026-12-28T12:15:00.000Z', at('2026-12-28T10:00:00.000Z'));
    expect(t.label).toBe('2 h 15 min');
    expect(t.expired).toBe(false);
    expect(t.urgent).toBe(false);
    expect(t.isNew).toBe(true);
    expect(t.progress).toBe(0);
  });

  it('formatea minutos sueltos y "menos de 1 min"', () => {
    expect(getAlertTiming(SENT, '2026-12-28T10:45:00.000Z', at('2026-12-28T10:00:00.000Z')).label).toBe('45 min');
    expect(getAlertTiming(SENT, '2026-12-28T10:00:30.000Z', at('2026-12-28T10:00:00.000Z')).label).toBe('menos de 1 min');
    expect(getAlertTiming(SENT, '2026-12-28T12:00:00.000Z', at('2026-12-28T10:00:00.000Z')).label).toBe('2 h');
  });

  it('marca urgente si queda <= 1 h o <= 20 % de vigencia', () => {
    const oneHour = getAlertTiming(SENT, '2026-12-28T14:00:00.000Z', at('2026-12-28T13:00:00.000Z'));
    expect(oneHour.urgent).toBe(true);
    const twentyPct = getAlertTiming(SENT, '2026-12-28T15:00:00.000Z', at('2026-12-28T14:00:00.000Z'));
    expect(twentyPct.urgent).toBe(true);
    expect(twentyPct.progress).toBeCloseTo(0.8, 5);
  });

  it('marca expirada y progreso 1 cuando ya pasó la fecha', () => {
    const t = getAlertTiming(SENT, '2026-12-28T11:00:00.000Z', at('2026-12-28T12:00:00.000Z'));
    expect(t.expired).toBe(true);
    expect(t.urgent).toBe(false);
    expect(t.isNew).toBe(false);
    expect(t.progress).toBe(1);
  });

  it('deja de ser "nueva" pasada 1 h desde el envío', () => {
    const t = getAlertTiming(SENT, '2026-12-28T20:00:00.000Z', at('2026-12-28T11:30:00.000Z'));
    expect(t.isNew).toBe(false);
  });

  it('escala con fechas inválidas o sin vigencia', () => {
    const t = getAlertTiming('no-es-fecha', 'tampoco', Date.now());
    expect(t.label).toBe('—');
    expect(t.expired).toBe(false);
    expect(t.urgent).toBe(false);
    expect(t.isNew).toBe(false);
    expect(t.progress).toBe(0);
    expect(t.expiresAt).toBe('');
  });

  it('devuelve la hora local de expiración HH:MM', () => {
    const t = getAlertTiming(SENT, '2026-12-28T12:05:00.000Z', at('2026-12-28T10:00:00.000Z'));
    expect(t.expiresAt).toMatch(/^\d{2}:\d{2}$/);
  });
});
