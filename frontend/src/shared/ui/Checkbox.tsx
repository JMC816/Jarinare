/**
 * @role: shared/ui — 체크박스 (권한 관리 화면과 같은 모양)
 * @rule: 표시와 클릭만 담당, 상태는 부모가 가짐
 */
interface Props {
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
  /** 화면 읽기 프로그램용 이름 */
  label?: string;
}

export function Checkbox({ checked, onChange, disabled, label }: Props) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      disabled={disabled}
      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 transition-colors ${
        checked
          ? 'border-blue bg-blue'
          : 'border-gray-300 bg-white hover:border-blue/50'
      } ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
    >
      {checked && (
        <svg
          width="11"
          height="11"
          viewBox="0 0 12 12"
          fill="none"
          stroke="white"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <polyline points="2 6 5 9 10 3" />
        </svg>
      )}
    </button>
  );
}
