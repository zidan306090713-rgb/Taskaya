// خلفية التطبيق: لون هادي + 3 بقع ملوّنة ناعمة ورا الكروت (زي GlowBg في التطبيق) بدل النجوم
export function Nebula() {
  return (
    <div className="nebula" aria-hidden="true">
      <span className="blob b1" />
      <span className="blob b2" />
      <span className="blob b3" />
    </div>
  );
}
