import React from 'react';

interface SectionProps {
  /** 区块标题 */
  title?: string;
  /** 额外的 className */
  className?: string;
  children?: React.ReactNode;
}

/**
 * 页面区块容器，带可选顶部标题。
 */
const Section: React.FC<SectionProps> = ({ title, className = '', children }) => {
  return (
    <section className={`mb-8 ${className}`}>
      {title && (
        <h2
          className="text-lg font-bold mb-4 pb-2 border-b"
          style={{
            color: 'var(--color-text-primary)',
            borderColor: 'var(--color-border-primary)',
          }}
        >
          {title}
        </h2>
      )}
      {children}
    </section>
  );
};

export default Section;
