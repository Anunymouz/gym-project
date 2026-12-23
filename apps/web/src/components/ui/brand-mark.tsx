import Image from 'next/image';

/** The BGYM symbol, in the version that shows up on the current background. */
export function BrandMark({ width = 84 }: { width?: number }) {
  const size = { width, height: Math.round(width * 0.86) };
  return (
    <>
      <Image src="/brand/bgym-mark.svg" alt="" {...size} className="dark:hidden" priority />
      <Image src="/brand/bgym-mark-on-dark.svg" alt="" {...size} className="hidden dark:block" priority />
    </>
  );
}
