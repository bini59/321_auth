import { useTheme, type ThemePreference } from '@/hooks/use-theme';

const PREVIEW: Record<ThemePreference, React.JSX.Element> = {
  light: (
    <div className="theme-preview" style={{ border: '1px solid #e5e8eb', background: '#f2f4f6' }}>
      <div style={{ width: 26, background: '#ffffff', borderRight: '1px solid #e5e8eb' }} />
      <div style={{ flex: 1, padding: 7, display: 'grid', gap: 4, alignContent: 'start' }}>
        <div style={{ height: 5, width: '60%', background: '#d1d6db', borderRadius: 3 }} />
        <div style={{ height: 5, width: '40%', background: '#e5e8eb', borderRadius: 3 }} />
      </div>
    </div>
  ),
  dark: (
    <div className="theme-preview" style={{ border: '1px solid #2a2f38', background: '#101216' }}>
      <div style={{ width: 26, background: '#1b1e24', borderRight: '1px solid #2a2f38' }} />
      <div style={{ flex: 1, padding: 7, display: 'grid', gap: 4, alignContent: 'start' }}>
        <div style={{ height: 5, width: '60%', background: '#383f4b', borderRadius: 3 }} />
        <div style={{ height: 5, width: '40%', background: '#242830', borderRadius: 3 }} />
      </div>
    </div>
  ),
  system: (
    <div className="theme-preview" style={{ border: '1px solid var(--border)' }}>
      <div style={{ flex: 1, background: '#f2f4f6', borderRight: '1px solid #e5e8eb' }} />
      <div style={{ flex: 1, background: '#101216' }} />
    </div>
  ),
};

const LABEL: Record<ThemePreference, string> = { light: '라이트', dark: '다크', system: '시스템' };

export function ThemePicker() {
  const { preference, resolved, setTheme } = useTheme();

  return (
    <div className="card" style={{ marginBottom: 12 }}>
      <div className="card-body">
        <div style={{ fontSize: 13.5, fontWeight: 600 }}>테마</div>
        <p className="muted" style={{ margin: '5px 0 14px', fontSize: 12.5 }}>
          시스템을 선택하면 OS 설정에 따라 자동으로 전환됩니다.
        </p>
        <div className="theme-cards" role="radiogroup" aria-label="테마">
          {(['light', 'dark', 'system'] as ThemePreference[]).map((value) => (
            <button
              key={value}
              role="radio"
              aria-checked={preference === value}
              className={preference === value ? 'theme-card active' : 'theme-card'}
              onClick={() => setTheme(value)}
            >
              {PREVIEW[value]}
              <span>{LABEL[value]}</span>
            </button>
          ))}
        </div>
        <div className="dim" style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border)', fontSize: 12 }}>
          현재 적용: {preference === 'system' ? `시스템 · ${LABEL[resolved]}` : LABEL[preference]}
        </div>
      </div>
    </div>
  );
}
