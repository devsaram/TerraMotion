import { useAppStore } from '@/store';

interface BrandLogoProps {
  className?: string;
}

/**
 * 다크/라이트 테마에 맞춰 자동으로 전환되는 TerraMotion 브랜드 로고
 */
export function BrandLogo({ className = 'h-9 w-9' }: BrandLogoProps) {
  const theme = useAppStore((s) => s.theme);
  const src = theme === 'light' ? '/logo_light.svg' : '/logo.svg';

  return (
    <img
      src={src}
      alt="TerraMotion Logo"
      className={`select-none object-contain ${className}`}
      draggable={false}
    />
  );
}
