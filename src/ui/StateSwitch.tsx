import type { TreeState } from '../interaction'

const OPTIONS: { state: TreeState; label: string; hint: string }[] = [
  { state: 'TREE', label: '聚攏', hint: '握拳或捏合' },
  { state: 'EXPLODE', label: '打散', hint: '張開手掌' },
]

interface ButtonProps {
  label: string
  hint: string
  pressed: boolean
  onClick: () => void
}

function GestureButton({ label, hint, pressed, onClick }: ButtonProps) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className="group cursor-pointer rounded-md px-2.5 py-2 whitespace-nowrap sm:px-4 text-left transition-colors hover:bg-line/50 aria-pressed:bg-lilac aria-pressed:text-night"
    >
      <span className="block text-sm font-semibold">{label}</span>
      <span className="block text-xs text-mist group-aria-pressed:text-night/75">{hint}</span>
    </button>
  )
}

const GROUP = 'flex gap-1 rounded-lg border border-line bg-panel p-1 *:flex-1'

interface Props {
  state: TreeState
  onChange: (state: TreeState) => void
  snowing: boolean
  onSnowToggle: () => void
  snowman: boolean
  onSnowmanToggle: () => void
}

/** 同時是手勢說明、目前狀態指示，以及沒有相機時的操作方式 */
export function StateSwitch(props: Props) {
  const { state, onChange, snowing, onSnowToggle, snowman, onSnowmanToggle } = props
  return (
    <div className="fixed bottom-4 left-4 z-20 flex flex-col gap-2 sm:bottom-6 sm:left-6 sm:flex-row">
      <div className={GROUP}>
        {OPTIONS.map((option) => (
          <GestureButton
            key={option.state}
            label={option.label}
            hint={option.hint}
            pressed={state === option.state}
            onClick={() => onChange(option.state)}
          />
        ))}
      </div>
      {/* 獨立開關，可與聚攏或打散並存 */}
      <div className={GROUP}>
        <GestureButton label="下雪" hint="食指繞圈" pressed={snowing} onClick={onSnowToggle} />
        <GestureButton label="雪人" hint="手掌托起" pressed={snowman} onClick={onSnowmanToggle} />
      </div>
    </div>
  )
}
