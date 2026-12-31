/* ── Estilos del panel de control (extraídos de dashboard.ts para acortarlo) ── */
export const DASHBOARD_STYLES = `    <style>
        :root {
            --primary: #3b82f6;
            --primary-light: rgba(59, 130, 246, 0.2);
            --secondary: #60a5fa;
            --bg: #0f172a;
            --card: #1e293b;
            --text: #f8fafc;
            --text-muted: #94a3b8;
            --border: rgba(255, 255, 255, 0.1);
            --accent: #f59e0b;
        }
        body {
            font-family: 'Outfit', sans-serif;
            background: var(--bg);
            color: var(--text);
            margin: 0;
            padding: 0;
            display: flex;
            justify-content: center;
            min-height: 100vh;
        }
        .container {
            max-width: 900px;
            width: 100%;
            padding: 40px 20px;
        }
        header {
            text-align: center;
            margin-bottom: 40px;
        }
        h1 {
            font-weight: 600;
            font-size: 2rem;
            margin: 0;
            background: linear-gradient(135deg, var(--primary), var(--secondary));
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
        }
        
        /* Tabs Styling */
        .tabs-nav {
            display: flex;
            gap: 10px;
            background: var(--card);
            padding: 6px;
            border-radius: 12px;
            box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05);
            margin-bottom: 30px;
            border: 1px solid var(--border);
        }
        .tab-btn {
            flex: 1;
            padding: 12px;
            border: none;
            background: transparent;
            color: var(--text-muted);
            font-weight: 600;
            cursor: pointer;
            border-radius: 8px;
            transition: all 0.2s;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 8px;
        }
        .tab-btn:hover {
            color: var(--primary);
            background: var(--primary-light);
        }
        .tab-btn.active {
            color: white;
            background: var(--primary);
            box-shadow: 0 4px 12px rgba(37, 99, 235, 0.2);
        }

        .tab-content {
            display: none;
            animation: fadeIn 0.3s ease-in-out;
        }
        .tab-content.active {
            display: block;
        }

        @keyframes fadeIn {
            from { opacity: 0; transform: translateY(10px); }
            to { opacity: 1; transform: translateY(0); }
        }

        .grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
            gap: 20px;
        }

        /* Test Dashboard Styles */
        .test-section {
            margin-bottom: 28px;
            background: var(--card);
            border: 1px solid var(--border);
            border-radius: 18px;
            overflow: hidden;
        }
        .test-section-header {
            display: flex;
            align-items: center;
            gap: 14px;
            padding: 18px 22px;
            background: rgba(255,255,255,0.03);
            border-bottom: 1px solid var(--border);
        }
        .test-section-icon {
            font-size: 1.6rem;
            line-height: 1;
        }
        .test-section-title {
            font-size: 1rem;
            font-weight: 700;
            color: var(--text);
        }
        .test-section-sub {
            font-size: 0.78rem;
            color: var(--text-muted);
            margin-top: 2px;
        }
        .test-cards-row {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
            gap: 0;
        }
        .test-card {
            padding: 20px 22px;
            border-right: 1px solid var(--border);
        }
        .test-card:last-child { border-right: none; }
        .test-card-header {
            display: flex;
            align-items: center;
            gap: 10px;
            margin-bottom: 10px;
        }
        .test-card-title {
            font-size: 0.95rem;
            font-weight: 700;
            color: var(--text);
        }
        .test-card-desc {
            font-size: 0.82rem;
            color: var(--text-muted);
            line-height: 1.5;
            margin-bottom: 16px;
        }
        .test-badge {
            font-size: 0.65rem;
            font-weight: 800;
            padding: 3px 8px;
            border-radius: 5px;
            letter-spacing: 0.06em;
            text-transform: uppercase;
            flex-shrink: 0;
        }
        .badge-aemet { background: rgba(251,146,60,.15); color: #fb923c; border: 1px solid rgba(251,146,60,.3); }
        .badge-email { background: rgba(56,189,248,.15); color: #38bdf8; border: 1px solid rgba(56,189,248,.3); }
        .badge-tg   { background: rgba(34,211,238,.15); color: #22d3ee; border: 1px solid rgba(34,211,238,.3); }
        .test-btn {
            width: 100%;
            padding: 10px 14px;
            border: none;
            border-radius: 9px;
            font-size: 0.85rem;
            font-weight: 700;
            cursor: pointer;
            margin-bottom: 14px;
            transition: opacity 0.2s, transform 0.1s;
        }
        .test-btn:hover { opacity: 0.85; transform: translateY(-1px); }
        .test-btn:active { transform: scale(0.97); }
        .test-btn:disabled { opacity: 0.5; cursor: not-allowed; }
        .btn-aemet { background: linear-gradient(135deg, #f97316, #fb923c); color: #fff; }
        .btn-email { background: linear-gradient(135deg, #0ea5e9, #38bdf8); color: #fff; }
        .btn-tg    { background: linear-gradient(135deg, #06b6d4, #22d3ee); color: #fff; }
        .card {
            background: var(--card);
            padding: 24px;
            border-radius: 16px;
            box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);
            border: 1px solid var(--border);
            transition: transform 0.2s, box-shadow 0.2s;
        }
        .card:hover {
            transform: translateY(-2px);
            box-shadow: 0 10px 15px -3px rgba(0,0,0,0.1);
        }
        .card h2 {
            margin-top: 0;
            font-size: 1.1rem;
            font-weight: 600;
            display: flex;
            align-items: center;
            gap: 10px;
            margin-bottom: 20px;
        }
        .input-group {
            margin-bottom: 15px;
        }
        label {
            display: block;
            margin-bottom: 6px;
            font-size: 0.85rem;
            font-weight: 500;
            color: var(--text-muted);
        }
        input, select {
            width: 100%;
            padding: 10px 14px;
            border: 1px solid var(--border);
            border-radius: 10px;
            box-sizing: border-box;
            font-family: inherit;
            font-size: 0.95rem;
            background: #0f172a;
            color: var(--text);
            transition: border-color 0.2s;
        }
        input:focus, select:focus {
            outline: none;
            border-color: var(--primary);
        }
        button {
            width: 100%;
            padding: 12px;
            background: var(--primary);
            color: white;
            border: none;
            border-radius: 10px;
            font-weight: 600;
            font-size: 0.95rem;
            cursor: pointer;
            transition: all 0.2s;
        }
        button:hover {
            filter: brightness(1.1);
            transform: scale(0.99);
        }
        button:disabled {
            background: #cbd5e1;
            cursor: not-allowed;
            transform: none;
        }
        .result {
            margin-top: 15px;
            padding: 12px;
            border-radius: 10px;
            font-size: 0.85rem;
            display: none;
            border: 1px solid transparent;
        }
        .success { background: #dcfce7; color: #166534; border-color: #bbf7d0; display: block; }
        .error { background: #fee2e2; color: #991b1b; border-color: #fecaca; display: block; }
        .loading { color: var(--text-muted); background: #0f172a; display: block; }

        table {
            width: 100%;
            border-collapse: separate;
            border-spacing: 0;
            margin-top: 10px;
        }
        th {
            padding: 12px;
            text-align: left;
            border-bottom: 2px solid var(--border);
            font-size: 0.85rem;
            color: var(--text-muted);
            text-transform: uppercase;
            letter-spacing: 0.05em;
        }
        td {
            padding: 16px 12px;
            border-bottom: 1px solid var(--border);
            font-size: 0.95rem;
        }
        
        .badge {
            padding: 4px 10px;
            border-radius: 20px;
            font-size: 0.75rem;
            font-weight: 700;
        }
        .badge-success { background: #dcfce7; color: #166534; }
        .badge-error { background: #fee2e2; color: #991b1b; }

        .footer-actions {
            margin-top: 40px;
            display: flex;
            justify-content: center;
            gap: 12px;
            align-items: center;
        }
        .logout-btn:hover {
            background: #fee2e2;
            color: #b91c1c;
        }

        /* Toggle Switch Styling */
        .switch {
            position: relative;
            display: inline-block;
            width: 44px;
            height: 24px;
        }
        .switch input {
            opacity: 0;
            width: 0;
            height: 0;
        }
        .slider {
            position: absolute;
            cursor: pointer;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            background-color: #cbd5e1;
            transition: .4s;
            border-radius: 24px;
        }
        .slider:before {
            position: absolute;
            content: "";
            height: 18px;
            width: 18px;
            left: 3px;
            bottom: 3px;
            background-color: white;
            transition: .4s;
            border-radius: 50%;
        }
        input:checked + .slider {
            background-color: var(--primary);
        }
        input:checked + .slider:before {
            transform: translateX(20px);
        }
        input:disabled + .slider {
            opacity: 0.5;
        }
    </style>`;
