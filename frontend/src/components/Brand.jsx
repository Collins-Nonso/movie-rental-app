export function BrandMark({className='',size=42}){
  return <img className={'movie-shop-mark '+className} src={import.meta.env.BASE_URL+'movie-shop.svg'} width={size} height={size} alt="" aria-hidden="true"/>;
}

export default function Brand({dark=false,subtitle='Management workspace'}){
  return <div className={`brand ${dark?'brand-dark':''}`}>
    <BrandMark className="brand-icon"/>
    <span><strong>Movie Shop</strong><small>{subtitle}</small></span>
  </div>;
}
