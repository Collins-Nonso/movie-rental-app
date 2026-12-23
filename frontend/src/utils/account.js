// Only the three fields accepted by PATCH /users/me can leave this form.
export function profileFields(user) {
  return {
    firstName: typeof user?.firstName==='string'?user.firstName:'',
    lastName: typeof user?.lastName==='string'?user.lastName:'',
    phone: typeof user?.phone==='string'?user.phone:''
  };
}
export function profilePatch(form, original) {
  const current=profileFields(form), previous=profileFields(original);
  const patch={};
  for (const key of ['firstName','lastName']) {
    const name=current[key].trim();
    if (name.length<2 || name.length>50) throw new Error('Enter a first and last name of 2–50 characters.');
    if(name!==previous[key]) patch[key]=name;
  }
  const phone=current.phone.trim();
  if(phone!==previous.phone){
    // The earlier API tests verify non-empty phone updates, not clearing a phone.
    if(!/^\+?[0-9]{10,15}$/.test(phone)) throw new Error('Enter a valid phone number (10–15 digits, optional +). Existing phone numbers cannot be cleared here.');
    patch.phone=phone;
  }
  if(!Object.keys(patch).length) throw new Error('No profile changes to save.');
  return patch;
}
export function sameAccount(a,b) {
  const first=a?.id??a?._id, second=b?.id??b?._id;
  return typeof first==='string'&&first===second&&a.role===b.role&&b.isActive!==false;
}
