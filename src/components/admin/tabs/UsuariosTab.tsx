import { STAT_GRAD, ADMIN_HEX } from '../../../theme/admin';
import type { AdminUser } from '../types';
import { TOTAL_POSTAL_PAGES } from '../types';
import { fmtD, downloadCsv } from '../helpers';
import { BTN, StatCard, Card, Loading, SearchBox } from '../AdminUi';
import { DataTable } from '../DataTable';
import { useAdmin } from '../AdminContext';

export const UsuariosTab = () => {
    const { users, stats, usersLoading, usersError, search, setSearch, postalProgress, setSelUser, userFilter, setUserFilter, userProv, setUserProv, notify, loadUsers, handleDeleteUser, loadPostalCodes, logAudit, filteredUsers, provinceOptions, userWeekly } = useAdmin();
    const exportUsersCsv = () => {
        if (filteredUsers.length === 0) { notify('err', 'No hay usuarios para exportar'); return; }
        const rows: (string | number)[][] = [
            ['Nombre', 'Email', 'Teléfono', 'Código postal', 'Verificado', 'Idioma', 'Alta', 'Severidades', 'Eventos'],
            ...filteredUsers.map(u => [
                u.name || '', u.email, u.phone || '', u.postalCode || '',
                u.isVerified ? 'Sí' : 'No', u.language || '', fmtD(u.createdAt),
                u.preferredSeverities.join(' | '), u.preferredEventTypes.join(' | '),
            ]),
        ];
        downloadCsv(`usuarios-meteoalerta-${new Date().toISOString().slice(0, 10)}.csv`, rows);
        logAudit(`Exportados ${filteredUsers.length} usuarios a CSV`);
        notify('ok', `CSV con ${filteredUsers.length} usuarios descargado`);
    };

            const counts = {
                all: users.length,
                verified: users.filter(u => u.isVerified).length,
                unverified: users.filter(u => !u.isVerified).length,
                withcp: users.filter(u => u.postalCode).length,
                nocp: users.filter(u => !u.postalCode).length,
            };
            const chipCls = (active: boolean) =>
                `px-3 py-1.5 rounded-full text-xs font-bold border transition-all ${active
                    ? 'bg-brand text-white border-brand shadow-sm'
                    : 'bg-surface text-ink-700 border-line hover:border-brand/50 hover:text-brand-ink'}`;
            const hasFilters = userFilter !== 'all' || !!userProv || !!search;
            return (
                <div className="space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <StatCard icon="group" color={STAT_GRAD.brand} label="Usuarios totales" value={stats?.total ?? '—'}
                            spark={userWeekly.map(w => w.value)} sparkColor={ADMIN_HEX.brand} />
                        <StatCard icon="verified_user" color={STAT_GRAD.green} label="Verificados" value={stats?.verified ?? '—'} />
                        <StatCard icon="markunread_mailbox" color={STAT_GRAD.orange} label="Con código postal" value={stats?.withPostalCode ?? '—'} />
                    </div>

                    <Card icon="person_search" title="Usuarios registrados" sub="Busca por nombre, email o código postal · pulsa una fila para ver la ficha" pad={false}
                        action={
                            <div className="flex gap-2">
                                <button type="button" onClick={() => loadUsers(true)} disabled={usersLoading} aria-busy={usersLoading} className={`${BTN} px-3 py-2 bg-surface-3 text-ink-700 hover:bg-surface-2`}>
                                    <span className="material-symbols-outlined" style={{ fontSize: 15 }} aria-hidden="true">refresh</span>Recargar
                                </button>
                                <button type="button" onClick={exportUsersCsv} disabled={filteredUsers.length === 0}
                                    className={`${BTN} px-3.5 py-2 bg-[var(--ok-solid)] text-white shadow hover:brightness-110`}>
                                    <span className="material-symbols-outlined" style={{ fontSize: 15 }} aria-hidden="true">download</span>CSV
                                </button>
                            </div>
                        }>
                        <div className="flex flex-col gap-3 p-4 border-b border-line/30">
                            <SearchBox value={search} onChange={setSearch} label="Buscar usuarios" placeholder="Buscar por nombre, email o código postal..." />
                            <div className="flex items-center gap-2 flex-wrap">
                                {([
                                    ['all', 'Todos'], ['verified', 'Verificados'], ['unverified', 'Sin verificar'],
                                    ['withcp', 'Con CP'], ['nocp', 'Sin CP'],
                                ] as const).map(([id, label]) => (
                                    <button type="button" key={id} onClick={() => setUserFilter(id)} aria-pressed={userFilter === id} className={chipCls(userFilter === id)}>
                                        {label} <span className={userFilter === id ? 'text-white/70' : 'text-ink-500'}>({counts[id]})</span>
                                    </button>
                                ))}
                                {provinceOptions.length > 0 ? (
                                    <select value={userProv} onChange={e => setUserProv(e.target.value)} aria-label="Filtrar por provincia"
                                        className="h-8 pl-2.5 pr-8 rounded-full border border-line bg-surface text-xs font-bold text-ink-700 outline-none focus:border-brand focus:ring-2 focus:ring-brand cursor-pointer">
                                        <option value="">Provincia (todas)</option>
                                        {provinceOptions.map(([pref, name]) => <option key={pref} value={pref}>{name}</option>)}
                                    </select>
                                ) : (
                                    <button type="button" onClick={() => void loadPostalCodes()} disabled={postalProgress.loading} aria-busy={postalProgress.loading}
                                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border border-dashed transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-60 ${postalProgress.loading
                                            ? 'text-ink-500 border-line cursor-wait'
                                            : 'text-brand-ink border-brand/50 hover:bg-brand/5'}`}>
                                        <span className={`material-symbols-outlined ${postalProgress.loading ? 'animate-spin' : ''}`} style={{ fontSize: 13 }} aria-hidden="true">{postalProgress.loading ? 'progress_activity' : 'download'}</span>
                                        {postalProgress.loading ? `Cargando CP ${postalProgress.done}/${TOTAL_POSTAL_PAGES}…` : 'Cargar provincias'}
                                    </button>
                                )}
                                {hasFilters && (
                                    <button type="button" onClick={() => { setSearch(''); setUserFilter('all'); setUserProv(''); }}
                                        className="px-3 py-1.5 rounded-full text-xs font-bold text-[var(--err-ink)] bg-[var(--err-tint)] border border-[var(--err-border)] hover:brightness-95 dark:hover:brightness-125 transition-all">
                                        Limpiar filtros
                                    </button>
                                )}
                            </div>
                        </div>
                        {usersError && (
                            <div role="alert" className="mx-4 mt-4 bg-[var(--err-tint)] border border-[var(--err-border)] rounded-xl px-4 py-3 flex items-center gap-2">
                                <span className="material-symbols-outlined text-[var(--err-ink)]" style={{ fontSize: 17 }} aria-hidden="true">error</span>
                                <p className="text-xs text-[var(--err-ink)]">{usersError}</p>
                            </div>
                        )}
                        {usersLoading ? <Loading rows={5} text="Cargando usuarios..." /> : (
                            <DataTable<AdminUser>
                                columns={[
                                    {
                                        key: 'usuario', label: 'Usuario',
                                        sortValue: u => (u.name || u.email || '').toLowerCase(),
                                        render: u => (
                                            <div className="flex items-center gap-2.5">
                                                <div className="w-8 h-8 rounded-full bg-brand/15 flex items-center justify-center text-brand-ink font-bold text-xs flex-shrink-0">
                                                    {(u.name || u.email || '?').charAt(0).toUpperCase()}
                                                </div>
                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-1.5">
                                                        <p className="font-bold truncate max-w-[180px]">{u.name || '—'}</p>
                                                        {u.isVerified && <><span className="material-symbols-outlined text-[var(--ok-ink)] flex-shrink-0" style={{ fontSize: 14 }} title="Verificado" aria-hidden="true">verified</span><span className="sr-only">Verificado</span></>}
                                                    </div>
                                                    <p className="text-xs text-ink-500 truncate max-w-[180px]">{u.email}</p>
                                                </div>
                                            </div>
                                        ),
                                    },
                                    {
                                        key: 'cp', label: 'Código Postal', className: 'hidden md:table-cell',
                                        sortValue: u => u.postalCode || '',
                                        render: u => <span className="font-mono font-bold text-ink-700">{u.postalCode || '—'}</span>,
                                    },
                                    {
                                        key: 'alertas', label: 'Alertas', className: 'hidden lg:table-cell',
                                        sortValue: u => u.preferredSeverities.length,
                                        render: u => <span className="text-[11px] font-bold bg-surface-2 text-ink-700 px-2 py-1 rounded-full">{u.preferredSeverities.length} niveles</span>,
                                    },
                                    {
                                        key: 'alta', label: 'Alta', className: 'hidden lg:table-cell',
                                        sortValue: u => u.createdAt || '',
                                        render: u => <span className="text-xs text-ink-500">{fmtD(u.createdAt)}</span>,
                                    },
                                    {
                                        key: 'acciones', label: 'Acciones', className: 'text-right',
                                        render: u => (
                                            <button type="button" onClick={e => { e.stopPropagation(); handleDeleteUser(u); }} aria-label={`Eliminar usuario ${u.email}`}
                                                className={`${BTN} px-3 py-1.5 bg-[var(--err-tint)] hover:brightness-95 dark:hover:brightness-125 text-[var(--err-ink)] ml-auto`}>
                                                <span className="material-symbols-outlined" style={{ fontSize: 14 }} aria-hidden="true">delete</span><span className="hidden sm:inline">Eliminar</span>
                                            </button>
                                        ),
                                    },
                                ]}
                                rows={filteredUsers}
                                rowKey={u => u.id}
                                pageSize={25}
                                onRowClick={u => setSelUser(u)}
                                emptyIcon="group_off"
                                emptyTitle="No se encontraron usuarios"
                                emptySub={hasFilters ? 'Prueba a quitar algún filtro' : undefined}
                                footer={(shown, total) => `${shown} en esta página · ${total} de ${users.length} usuarios · pulsa una fila para abrir la ficha`}
                            />
                        )}
                    </Card>
                </div>
            );
    
};
