import React from 'react';

interface BidiCounterProps {
  current: number | string;
  total: number | string;
  separator?: string;
  className?: string;
}

/**
 * Renders numeric ratio counters (e.g. "3/7", "12/21", "0 / 10,000") inside a
 * Unicode-isolated LTR <bdi> element so Arabic RTL layouts never visually
 * reverse the numerator and denominator (e.g. never rendering "2/7" as "7/2").
 */
export const BidiCounter: React.FC<BidiCounterProps> = ({
  current,
  total,
  separator = '/',
  className = '',
}) => {
  return (
    <bdi dir="ltr" className={`inline-block tabular-nums [unicode-bidi:isolate] ${className}`}>
      {current}
      {separator}
      {total}
    </bdi>
  );
};
