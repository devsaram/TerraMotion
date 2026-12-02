import { useEffect, useState } from 'react';

interface YearInputProps {
  value: number;
  onChange: (year: number) => void;
  className?: string;
  placeholder?: string;
}

/**
 * 기원전(음수, 예: -500) 입력 시 '-' 단독 입력이나 빈 문자열 중간 상태를 허용하는 연도 전용 입력 컴포넌트
 */
export function YearInput({
  value,
  onChange,
  className = '',
  placeholder,
}: YearInputProps) {
  const [text, setText] = useState(() => String(value));
  const [focused, setFocused] = useState(false);

  // 프리셋 클릭 등 외부에서 value가 바뀔 때 동기화
  useEffect(() => {
    if (!focused) {
      setText(String(value));
    }
  }, [value, focused]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value;
    // 부호(-), 숫자만 허용
    if (!/^-?\d*$/.test(next)) return;
    setText(next);

    if (next !== '' && next !== '-') {
      const parsed = Number(next);
      if (Number.isFinite(parsed)) {
        onChange(parsed);
      }
    }
  };

  const handleBlur = () => {
    setFocused(false);
    if (text === '' || text === '-') {
      setText(String(value));
      return;
    }
    const parsed = Number(text);
    if (Number.isFinite(parsed)) {
      setText(String(parsed));
      if (parsed !== value) onChange(parsed);
    } else {
      setText(String(value));
    }
  };

  return (
    <input
      type="text"
      inputMode="numeric"
      value={text}
      placeholder={placeholder}
      onFocus={() => setFocused(true)}
      onBlur={handleBlur}
      onChange={handleChange}
      className={className}
    />
  );
}
