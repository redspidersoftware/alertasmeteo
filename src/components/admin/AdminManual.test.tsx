import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { AdminManual } from './AdminManual';

describe('AdminManual', () => {
    it('renderiza el contenido del MANUAL_ADMIN.md dentro del diálogo', () => {
        render(<AdminManual onClose={() => {}} />);

        expect(screen.getByRole('dialog')).toBeInTheDocument();
        expect(screen.getByText('Manual del administrador')).toBeInTheDocument();

        // Secciones principales incrustadas desde la raíz del repo
        expect(screen.getByRole('heading', { level: 2, name: /1\. Acceso y sesión/ })).toBeInTheDocument();
        expect(screen.getByRole('heading', { level: 2, name: /10\. Pestaña Tests/ })).toBeInTheDocument();

        // El índice apunta a los anclas con slug de GitHub
        // (marked percentcodifica los no-ASCII: el navegador lo decodifica al saltar)
        const tocLink = screen.getByRole('link', { name: 'Acceso y sesión' });
        expect(tocLink).toHaveAttribute('href', '#1-acceso-y-sesi%C3%B3n');

        // Los enlaces a otros documentos del repo abren en GitHub (no existen como ruta web)
        // Aparece en la intro y en "Enlaces relacionados": comprobamos el primero
        const [adminDoc] = screen.getAllByRole('link', { name: 'ADMIN.md' });
        expect(adminDoc).toHaveAttribute('href',
            'https://github.com/redspidersoftware/alertasmeteo/blob/main/ADMIN.md');
        expect(adminDoc).toHaveAttribute('target', '_blank');
    });

    it('cierra con Escape y con el botón Cerrar', () => {
        // jsdom no trae rAF por defecto y useModalFocus lo usa para el foco inicial
        vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
            cb(0);
            return 0;
        });
        vi.stubGlobal('cancelAnimationFrame', vi.fn());

        const onClose = vi.fn();
        render(<AdminManual onClose={onClose} />);

        fireEvent.keyDown(document, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByRole('button', { name: 'Cerrar el manual' }));
        expect(onClose).toHaveBeenCalledTimes(2);

        vi.unstubAllGlobals();
    });
});
