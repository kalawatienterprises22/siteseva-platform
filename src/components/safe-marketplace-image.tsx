"use client";

import {useState} from "react";

type Props = {
  src: string;
  alt: string;
  className?: string;
  loading?: "eager" | "lazy";
  decoding?: "async" | "auto" | "sync";
  sizes?: string;
  style?: React.CSSProperties;
};

export function SafeMarketplaceImage({src,alt,className,loading="lazy",decoding="async",sizes,style}:Props) {
  const [failed,setFailed]=useState(false);
  if(failed) return <div className="result-photo-fallback" role="img" aria-label={alt}>🚜</div>;
  return <img src={src} alt={alt} className={className} loading={loading} decoding={decoding} sizes={sizes} style={style} onError={()=>setFailed(true)}/>;
}
