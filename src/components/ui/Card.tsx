import React from 'react';

interface CardProps {
  /** 卡片标题 */
  title?: string;
  /** 标题左侧图标 */
  icon?: React.ReactNode;
  /** 额外的 className */
  className?: string;
  children?: React.ReactNode;
}

/**
 * 通用卡片容器，使用 glass-panel + card-glow 样式。
 * 标题行支持可选图标。
 */
const Card: React.FC<CardProps> = ({ title, icon, className = '', children }) => {
  return (
    <div
      className={`glass-panel card-glow rounded-xl p-6 ${className}`}
      style={{ background: 'var(--color-bg-card)' }}
    >
      {(title || icon) && (
        <div className="flex items-center gap-2 mb-4">
          {icon && (
            <span className="flex-shrink-0" style={{ color: 'var(--color-text-primary)' }}>
              {icon}
            </span>
          )}
          {title && (
            <h3
              className="text-base font-semibold m-0"
              style={{ color: 'var(--color-text-primary)' }}
            >
              {title}
            </h3>
          )}
        </div>
      )}
      {children}
    </div>
  );
};

export default Card;
