import React from 'react';

type IconSize = 20 | 24 | 32;

interface IconProps {
  /** 要渲染的图标（SVG 组件或任意 ReactNode） */
  icon: React.ReactNode;
  /** 固定尺寸：20 / 24 / 32（px），默认 24 */
  size?: IconSize;
  /** 覆盖颜色，默认继承父级 */
  color?: string;
  /** 额外 className */
  className?: string;
}

/**
 * 图标封装组件，统一限定尺寸为 20 / 24 / 32 px。
 */
const Icon: React.FC<IconProps> = ({ icon: iconNode, size = 24, color, className = '' }) => {
  return (
    <span
      className={`inline-flex flex-shrink-0 items-center justify-center ${className}`}
      style={{ width: size, height: size, color: color ?? 'currentColor' }}
      aria-hidden="true"
    >
      {iconNode}
    </span>
  );
};

export default Icon;
