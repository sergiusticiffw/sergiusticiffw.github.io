import React from 'react';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  className?: string;
}

const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  subtitle,
  className = '',
}) => {
  return (
    <div className={`mb-5 pt-4 flex flex-col items-stretch ${className}`}>
      <h1 className="m-0 text-2xl font-bold tracking-tight text-white text-left">
        {title}
      </h1>
      {subtitle && (
        <p className="m-0 mt-1 text-sm text-white/50 text-left">{subtitle}</p>
      )}
    </div>
  );
};

export default PageHeader;
