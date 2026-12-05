// سطر وهمي جوه نص حقيقي (رقم، اسم، تاريخ): بياخد ارتفاع السطر نفسه فمفيش نطّة لما البيانات توصل
export function SkText({ w = 60 }: { w?: number | string }) {
  return <span className="sk sk-txt" style={{ width: typeof w === 'number' ? `${w}px` : w }} aria-hidden="true" />;
}
