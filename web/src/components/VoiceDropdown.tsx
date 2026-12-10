// Lucian UX/UI Prompt #413 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#413
import React, {useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {AudioLines, Mic} from 'lucide-react';

/**
 * 全片配音音色下拉（移植自 Lucian #413）
 *
 * 交互与动效按原设计保留：
 * - 悬停 120ms 后展开、移开 240ms 后收起；点击可切换，悬停后 500ms 内的点击不误触关闭
 * - 面板自触发按钮下方 8px 处弹出（origin 50% -10px），关闭时回落 -8px 并缩到 0.9
 * - 选项逐条错峰入场（60ms + i×35ms），高亮条按 --hy 滑到当前项
 * - 方向键 / Home / End / Esc 键盘导航，Esc 关闭并归还焦点
 * - prefers-reduced-motion 下所有过渡归零
 */

export type VoiceOption = {
  value: 'male' | 'female';
  label: string;
  desc: string;
};

/** 音色选项：男声在前，与业务默认值一致 */
export const VOICE_OPTIONS: VoiceOption[] = [
  {value: 'male', label: '男声·云希', desc: '沉稳清晰，适合功能讲解'},
  {value: 'female', label: '女声·晓晓', desc: '明亮亲和，适合场景介绍'},
];

interface VoiceDropdownProps {
  /** 当前音色，允许传入历史完整语音名，内部归一化后再匹配选项 */
  value: string;
  onChange: (voice: 'male' | 'female') => void;
  disabled?: boolean;
}

/**
 * 把任意形态的音色值归一化为选项值：
 * 兼容 'male' / 'female' 简写与历史数据里的完整语音名（zh-CN-YunxiNeural 等）。
 * 无法识别时按默认男声处理，避免触发器出现空白标签。
 */
function normalizeVoice(voice: string | undefined): 'male' | 'female' {
  const raw = String(voice || '').toLowerCase();
  if (raw === 'female' || raw.includes('xiaoxiao')) return 'female';
  return 'male';
}

/** 组件样式：全部收在 .u413 作用域内，不触碰全局样式 */
const STYLE = `
.u413{position:relative;display:inline-block;color:#1C201E;
  --u413-surface:#FFFFFF;
  --u413-surface-2:#F6F6F2;
  --u413-ink:#1C201E;
  --u413-ink-3:#8E9390;
  --u413-line-2:rgba(28,32,30,.12);
  --u413-accent:#35684F;
  --u413-shadow:rgba(28,32,30,.10);
  --u413-shadow-strong:rgba(28,32,30,.20);
  --u413-ease:cubic-bezier(.2,.8,.2,1);
  --u413-spring:cubic-bezier(.34,1.45,.64,1);
}
.u413 *,.u413 *::before,.u413 *::after{box-sizing:border-box}
.u413-tr{display:inline-flex;align-items:center;gap:5px;height:36px;padding:0 12px 0 15px;
  border:0;border-radius:99px;background:var(--u413-surface);
  box-shadow:0 0 0 1px var(--u413-line-2),0 1px 2px var(--u413-shadow);
  font:inherit;font-size:13px;font-weight:650;color:var(--u413-ink);letter-spacing:-.01em;
  cursor:pointer;-webkit-tap-highlight-color:transparent;
  transition:box-shadow .2s,background-color .2s}
.u413-tr:hover,.u413-tr[aria-expanded="true"]{background:var(--u413-surface-2)}
.u413-tr:active{transform:scale(.96)}
.u413-tr[disabled]{opacity:.45;cursor:not-allowed}
.u413-tr svg.u413-cv{width:12px;height:12px;fill:none;stroke:currentColor;stroke-width:1.8;
  stroke-linecap:round;stroke-linejoin:round;opacity:.7;
  transition:transform .5s cubic-bezier(.3,1.6,.5,1)}
.u413-tr[aria-expanded="true"] svg.u413-cv{transform:rotate(180deg)}
.u413-tr:focus-visible{outline:2px solid var(--u413-accent);outline-offset:2px}
.u413-pn{position:absolute;left:50%;top:calc(100% + 6px);width:272px;margin-left:-136px;z-index:60;
  padding:6px;border-radius:18px;background:var(--u413-surface);
  box-shadow:0 0 0 1px var(--u413-line-2),0 2px 4px -2px var(--u413-shadow),0 26px 50px -18px var(--u413-shadow-strong);
  transform-origin:50% -10px;opacity:0;visibility:hidden;transform:translateY(-8px) scale(.9);
  transition:opacity .15s ease-in,transform .2s ease-in,visibility 0s .2s}
.u413.is-open .u413-pn{opacity:1;visibility:visible;transform:none;
  transition:opacity .2s var(--u413-ease),transform .55s cubic-bezier(.25,1.45,.45,1),visibility 0s}
.u413-pn::before{content:"";position:absolute;left:0;right:0;top:-12px;height:12px}
.u413-hl{position:absolute;left:6px;right:6px;top:0;height:52px;border-radius:12px;
  background:var(--u413-surface-2);opacity:0;transform:translateY(var(--hy,6px));
  transition:transform .4s cubic-bezier(.3,1.35,.5,1),opacity .2s}
.u413-pn.is-hl .u413-hl{opacity:1}
.u413-ls{position:relative;margin:0;padding:0;list-style:none}
.u413-it{display:flex;align-items:center;gap:12px;width:100%;height:52px;padding:0 10px;
  border:0;border-radius:12px;background:transparent;text-align:left;
  font:inherit;color:var(--u413-ink);cursor:pointer;
  opacity:0;transform:translateY(-4px);
  transition:opacity .2s,transform .3s var(--u413-ease)}
.u413.is-open .u413-it{opacity:1;transform:none;
  transition:opacity .3s var(--u413-ease) calc(60ms + var(--i) * 35ms),
             transform .5s cubic-bezier(.3,1.4,.5,1) calc(60ms + var(--i) * 35ms)}
.u413-it:focus-visible{outline:2px solid var(--u413-accent);outline-offset:-2px}
.u413-ic{display:grid;place-items:center;width:34px;height:34px;flex:none;border-radius:10px;
  background:var(--c1);color:var(--c2);transition:transform .45s var(--u413-spring)}
.u413-it.is-on .u413-ic{transform:scale(1.08) rotate(-4deg)}
.u413-ic svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.6;
  stroke-linecap:round;stroke-linejoin:round}
.u413-it b{display:block;font-size:13px;font-weight:700;letter-spacing:-.02em}
.u413-it small{display:block;margin-top:2px;font-size:11px;color:var(--u413-ink-3)}
.u413-c1{--c1:#EAF2ED;--c2:#35684F}
.u413-c2{--c1:#FFF1DE;--c2:#D6731E}
@media (max-width:480px){
  .u413-pn{left:0;margin-left:0;transform-origin:24px -10px}
}
@media (prefers-reduced-motion:reduce){
  .u413-pn,.u413-it,.u413-hl,.u413-tr,.u413-tr svg.u413-cv{transition:none!important}
}
`;

export const VoiceDropdown: React.FC<VoiceDropdownProps> = ({value, onChange, disabled = false}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const openTimer = useRef<number | null>(null);
  const closeTimer = useRef<number | null>(null);
  const hoverAt = useRef(0);

  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [highlightY, setHighlightY] = useState(6);

  const current = normalizeVoice(value);
  const currentOption = VOICE_OPTIONS.find((option) => option.value === current) ?? VOICE_OPTIONS[0];

  /** 打开/收起面板；back 为真时把焦点归还触发器 */
  const setPanel = useCallback(
    (next: boolean, back = false) => {
      if (openTimer.current) window.clearTimeout(openTimer.current);
      if (closeTimer.current) window.clearTimeout(closeTimer.current);
      setOpen((prev) => {
        if (prev === next) return prev;
        if (!next) {
          setActive(-1);
          if (back) triggerRef.current?.focus({preventScroll: true});
        }
        return next;
      });
    },
    [],
  );

  /** 悬停进入：延迟 120ms 展开，避免掠过即弹 */
  const handleEnter = (event: React.PointerEvent) => {
    if (disabled || event.pointerType !== 'mouse') return;
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    if (open) return;
    if (openTimer.current) window.clearTimeout(openTimer.current);
    openTimer.current = window.setTimeout(() => {
      hoverAt.current = Date.now();
      setPanel(true);
    }, 120);
  };

  /** 悬停离开：延迟 240ms 收起，留出移动到面板的时间 */
  const handleLeave = (event: React.PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    if (openTimer.current) window.clearTimeout(openTimer.current);
    if (!open) return;
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setPanel(false), 240);
  };

  /** 高亮条跟随当前项：位置 = 选项 offsetTop + 面板内边距 */
  useLayoutEffect(() => {
    if (active < 0) return;
    const item = itemRefs.current[active];
    if (item) setHighlightY(item.offsetTop + 6);
  }, [active, open]);

  /** 点击外部收起；组件卸载时清理计时器 */
  useEffect(() => {
    const handleOutside = (event: PointerEvent) => {
      const root = rootRef.current;
      if (!root) return;
      const target = event.target as Node;
      if (open && !root.contains(target)) setPanel(false);
    };
    document.addEventListener('pointerdown', handleOutside, true);
    return () => {
      document.removeEventListener('pointerdown', handleOutside, true);
      if (openTimer.current) window.clearTimeout(openTimer.current);
      if (closeTimer.current) window.clearTimeout(closeTimer.current);
    };
  }, [open, setPanel]);

  /** 焦点整体离开组件时收起（onBlur 会冒泡，等价于原实现的 focusout） */
  const handleBlur = (event: React.FocusEvent<HTMLDivElement>) => {
    if (!open) return;
    const next = event.relatedTarget as Node | null;
    if (next && !event.currentTarget.contains(next)) setPanel(false);
  };

  const moveTo = (index: number, focus = true) => {
    setActive(index);
    if (focus) itemRefs.current[index]?.focus({preventScroll: true});
  };

  /** 触发器键盘：上下键直接展开并聚焦首/末项，Esc 收起 */
  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setPanel(true);
      const index = event.key === 'ArrowDown' ? 0 : VOICE_OPTIONS.length - 1;
      window.requestAnimationFrame(() => moveTo(index));
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      setPanel(false, true);
    }
  };

  /** 面板键盘：上下循环、Home/End 跳转、Esc 收起并归还焦点 */
  const handlePanelKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const total = VOICE_OPTIONS.length;
    const from = active < 0 ? itemRefs.current.indexOf(document.activeElement as HTMLButtonElement) : active;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setPanel(false, true);
      return;
    }
    let target: number | null = null;
    if (event.key === 'ArrowDown') target = from + 1;
    else if (event.key === 'ArrowUp') target = from - 1;
    else if (event.key === 'Home') target = 0;
    else if (event.key === 'End') target = total - 1;
    if (target === null) return;
    event.preventDefault();
    moveTo((target + total) % total);
  };

  /** 选中音色：写回业务状态并收起面板 */
  const selectVoice = (voice: 'male' | 'female') => {
    onChange(voice);
    setPanel(false, true);
  };

  return (
    <div ref={rootRef} className={`u413${open ? ' is-open' : ''}`} onBlur={handleBlur}>
      <style>{STYLE}</style>

      <button
        ref={triggerRef}
        type="button"
        className="u413-tr"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls="u413-voice-panel"
        aria-label={`全片配音音色：${currentOption.label}`}
        disabled={disabled}
        onClick={() => {
          // 悬停刚展开时的点击不立即收起，避免「悬停后点击」被当成关闭
          if (open && Date.now() - hoverAt.current < 500) return;
          setPanel(!open);
        }}
        onPointerEnter={handleEnter}
        onPointerLeave={handleLeave}
        onKeyDown={handleTriggerKeyDown}
      >
        <span>{currentOption.label}</span>
        <svg className="u413-cv" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M3 4.8 6 7.8l3-3" />
        </svg>
      </button>

      <div
        ref={panelRef}
        id="u413-voice-panel"
        className={`u413-pn${active >= 0 ? ' is-hl' : ''}`}
        role="menu"
        aria-label="全片配音音色"
        inert={!open}
        style={{'--hy': `${highlightY}px`} as React.CSSProperties}
        onPointerEnter={handleEnter}
        onPointerLeave={(event) => {
          handleLeave(event);
          // 指针离开面板即清掉高亮，与原实现的 pn.pointerleave 一致
          setActive(-1);
        }}
        onKeyDown={handlePanelKeyDown}
      >
        <span className="u413-hl" aria-hidden="true" />
        <ul className="u413-ls">
          {VOICE_OPTIONS.map((option, index) => {
            const selected = option.value === current;
            const Icon = option.value === 'male' ? Mic : AudioLines;
            return (
              <li key={option.value}>
                <button
                  ref={(node) => {
                    itemRefs.current[index] = node;
                  }}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  tabIndex={-1}
                  className={`u413-it${index === active ? ' is-on' : ''} u413-c${index + 1}`}
                  style={{'--i': index} as React.CSSProperties}
                  onPointerEnter={() => setActive(index)}
                  onClick={() => selectVoice(option.value)}
                >
                  <span className="u413-ic" aria-hidden="true">
                    <Icon />
                  </span>
                  <span>
                    <b>{option.label}</b>
                    <small>{option.desc}</small>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
};
