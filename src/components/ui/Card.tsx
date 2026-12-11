import type { HTMLAttributes, ReactNode } from 'react';

export type CardPadding = 'none' | 'sm' | 'md' | 'lg';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  padding?: CardPadding;
  interactive?: boolean;
  as?: 'div' | 'section' | 'article';
}

export function Card({
  padding = 'none',
  interactive = false,
  as: Component = 'div',
  className = '',
  children,
  ...rest
}: CardProps) {
  const classes = [
    'ui-card',
    `ui-card--padding-${padding}`,
    interactive ? 'ui-card--interactive' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <Component className={classes} {...rest}>
      {children}
    </Component>
  );
}

export interface CardHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function CardHeader({
  title,
  subtitle,
  icon,
  actions,
  className = '',
}: CardHeaderProps) {
  return (
    <div className={`ui-card__header ${className}`.trim()}>
      <div className="flex items-start gap-3 min-w-0">
        {icon && (
          <span
            className="ui-modal__icon"
            aria-hidden="true"
          >
            {icon}
          </span>
        )}
        <div className="min-w-0">
          <h3 className="ui-card__title">{title}</h3>
          {subtitle && <p className="ui-card__subtitle">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function CardBody({
  className = '',
  children,
  ...rest
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`ui-card__body ${className}`.trim()} {...rest}>
      {children}
    </div>
  );
}

export function CardFooter({
  className = '',
  children,
  ...rest
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`ui-card__footer ${className}`.trim()} {...rest}>
      {children}
    </div>
  );
}

/* ==========================================================================
   PAGE HEADER & SECTION
   ========================================================================== */
export interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  badge?: ReactNode;
  breadcrumb?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  description,
  badge,
  breadcrumb,
  actions,
  className = '',
}: PageHeaderProps) {
  return (
    <header className={`ui-page-header ${className}`.trim()}>
      <div className="min-w-0">
        {breadcrumb && <div style={{ marginBottom: 'var(--space-1-5)' }}>{breadcrumb}</div>}
        <div className="ui-page-header__title-row">
          <h1 className="ui-page-header__title">{title}</h1>
          {badge}
        </div>
        {description && <p className="ui-page-header__desc">{description}</p>}
      </div>
      {actions && <div className="ui-page-header__actions">{actions}</div>}
    </header>
  );
}

export interface SectionProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  stepNumber?: string;
}

export function Section({
  title,
  description,
  actions,
  stepNumber,
  className = '',
  children,
  ...rest
}: SectionProps) {
  return (
    <Card as="section" padding="none" className={className} {...rest}>
      {title && (
        <CardHeader
          title={title}
          subtitle={description}
          icon={
            stepNumber ? (
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-small-size)', fontWeight: 700 }}>
                {stepNumber}
              </span>
            ) : undefined
          }
          actions={actions}
        />
      )}
      <CardBody>{children}</CardBody>
    </Card>
  );
}
