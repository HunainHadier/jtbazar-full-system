import { useEffect, useRef, useState } from 'react'
import { Building2, LoaderCircle, MapPin, Save, ShieldCheck, Store, Upload } from 'lucide-react'
import { Badge, Button, Card, PageHeader } from '../components/ui'
import { useVendorAuth } from '../context/VendorAuthContext'
import {
  getVendorDocumentSignedUrls, updateVendorShopProfile, uploadVendorShopImage,
} from '../services/marketplaceApi'

const PAKISTANI_MOBILE_ERROR = 'Enter a valid Pakistani mobile number: 03001234567 or +923001234567.'
const SHOP_DAYS = ['monday','tuesday','wednesday','thursday','friday','saturday','sunday'] as const
type ShopSchedule = Record<string,{enabled:boolean;open:string;close:string}>
const defaultShopSchedule: ShopSchedule = Object.fromEntries(SHOP_DAYS.map(day=>[day,{enabled:true,open:'09:00',close:'22:00'}]))

// Mirror the seller_profiles check: ^(03[0-9]{9}|[+]923[0-9]{9})$. Accept
// common spacing and both accepted prefixes, then save the local 03 form.
function normalizePakistaniMobile(value: string): string | null {
  const compact = value.trim().replace(/[\s-]/g, '')
  if (/^03\d{9}$/.test(compact)) return compact
  if (/^\+923\d{9}$/.test(compact)) return `0${compact.slice(3)}`
  return null
}

export function SettingsPage() {
  const { user, seller, setSellerProfile } = useVendorAuth()
  const [shopName,setShopName]=useState('')
  const [slug,setSlug]=useState('')
  const [description,setDescription]=useState('')
  const [phone,setPhone]=useState('')
  const [currentAddress,setCurrentAddress]=useState('')
  const [completeAddress,setCompleteAddress]=useState('')
  const [latitude,setLatitude]=useState('')
  const [longitude,setLongitude]=useState('')
  const [locationLabel,setLocationLabel]=useState('')
  const [locationAccuracy,setLocationAccuracy]=useState<number|null>(null)
  const [locating,setLocating]=useState(false)
  const [showOnMap,setShowOnMap]=useState(false)
  const [shopIsOpen,setShopIsOpen]=useState(true)
  const [shopSchedule,setShopSchedule]=useState<ShopSchedule>(defaultShopSchedule)
  const [preparationMinutes,setPreparationMinutes]=useState('30')
  const [minimumOrderValue,setMinimumOrderValue]=useState('0')
  const [shopImageFile,setShopImageFile]=useState<File|null>(null)
  const [coverImageFile,setCoverImageFile]=useState<File|null>(null)
  const [cuisineTypes,setCuisineTypes]=useState('')
  const [documentUrls,setDocumentUrls]=useState<{cnicFront:string|null;cnicBack:string|null;verification:string|null}>({cnicFront:null,cnicBack:null,verification:null})
  const [saving,setSaving]=useState(false)
  const [loadingDocuments,setLoadingDocuments]=useState(false)
  const [error,setError]=useState('')
  const [phoneError,setPhoneError]=useState('')
  const [success,setSuccess]=useState('')
  const dirtyRef=useRef(false)

  useEffect(()=>{
    if(dirtyRef.current)return
    setShopName(String(seller?.shop_name??''));setSlug(String(seller?.slug??''))
    setDescription(String(seller?.description??''));setPhone(String(seller?.phone??''))
    setCurrentAddress(String(seller?.current_address??seller?.shop_location_label??''))
    setCompleteAddress(String(seller?.complete_address??''))
    setLatitude(seller?.shop_lat==null?'':String(seller.shop_lat));setLongitude(seller?.shop_lng==null?'':String(seller.shop_lng))
    setLocationLabel(String(seller?.shop_location_label??''));setShowOnMap(Boolean(seller?.show_shop_on_map))
    setShopIsOpen(seller?.shop_is_open!==false)
    const savedHours=seller?.shop_hours&&typeof seller.shop_hours==='object'?seller.shop_hours:{}
    setShopSchedule(Object.fromEntries(SHOP_DAYS.map(day=>{const value=savedHours[day];return [day,value&&typeof value==='object'?{enabled:value.enabled!==false,open:/^\d{2}:\d{2}$/.test(String(value.open??''))?String(value.open):'09:00',close:/^\d{2}:\d{2}$/.test(String(value.close??''))?String(value.close):'22:00'}:defaultShopSchedule[day]]})))
    setPreparationMinutes(String(seller?.preparation_minutes??30))
    setMinimumOrderValue(String(seller?.minimum_order_value??0))
    const foodProfile=seller?.food_profile&&typeof seller.food_profile==='object'?seller.food_profile:{}
    setCuisineTypes(Array.isArray(foodProfile.cuisine_types)?foodProfile.cuisine_types.join(', '):'')
  },[seller?.id,seller?.shop_name,seller?.slug,seller?.description,seller?.phone,seller?.current_address,seller?.complete_address,seller?.shop_lat,seller?.shop_lng,seller?.shop_location_label,seller?.show_shop_on_map])

  useEffect(()=>{
    let active=true
    if(!seller){setDocumentUrls({cnicFront:null,cnicBack:null,verification:null});return}
    setLoadingDocuments(true)
    getVendorDocumentSignedUrls(seller).then(urls=>{if(active)setDocumentUrls(urls)})
      .catch(()=>{if(active)setDocumentUrls({cnicFront:null,cnicBack:null,verification:null})})
      .finally(()=>{if(active)setLoadingDocuments(false)})
    return()=>{active=false}
  },[seller?.id,seller?.cnic_front_path,seller?.cnic_back_path,seller?.document_path])

  const save=async()=>{
    if(!user||!seller)return
    if(shopName.trim().length<2||!slug.trim()||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)||description.trim().length<10||currentAddress.trim().length<3||completeAddress.trim().length<10){
      setError('Please complete shop name, valid URL slug, description and both address fields.');return
    }
    const normalizedPhone=normalizePakistaniMobile(phone)
    if(!normalizedPhone){setPhoneError(PAKISTANI_MOBILE_ERROR);setError('');return}
    setPhoneError('')
    const foodBusiness=['restaurant','grocery_store','bakery','cafe'].includes(String(seller.business_type??'').toLowerCase())
    if(foodBusiness&&(!Number.isInteger(Number(preparationMinutes))||Number(preparationMinutes)<1||Number(preparationMinutes)>1440)){setError('Preparation time must be a whole number from 1 to 1440 minutes.');return}
    if(foodBusiness&&(!Number.isFinite(Number(minimumOrderValue))||Number(minimumOrderValue)<0)){setError('Minimum order amount must be zero or more.');return}
    setPhone(normalizedPhone)
    const lat=latitude.trim()?Number(latitude):null, lng=longitude.trim()?Number(longitude):null
    if((lat===null)!==(lng===null)|| (lat!==null&&(!Number.isFinite(lat)||lat < -90||lat>90||lng===null||lng < -180||lng>180))){
      setError('The saved shop location is incomplete. Use device location or contact support before saving.');return
    }
    if(showOnMap&&(!locationLabel.trim()||lat===null||lng===null)){setError('Add a public area label and set your shop location on the map before enabling public map visibility.');return}
    if(shopImageFile&&(shopImageFile.size>5*1024*1024||!['image/jpeg','image/png','image/webp','image/avif'].includes(shopImageFile.type))){setError('Shop image must be JPG, PNG, WebP or AVIF and no larger than 5 MB.');return}
    if(coverImageFile&&(coverImageFile.size>5*1024*1024||!['image/jpeg','image/png','image/webp','image/avif'].includes(coverImageFile.type))){setError('Restaurant cover must be JPG, PNG, WebP or AVIF and no larger than 5 MB.');return}
    setSaving(true);setError('');setSuccess('')
    try{
      const newImage=shopImageFile?await uploadVendorShopImage(shopImageFile):null
      const newCover=coverImageFile?await uploadVendorShopImage(coverImageFile):null
      const previousFoodProfile=seller.food_profile&&typeof seller.food_profile==='object'?seller.food_profile:{}
      const saved=await updateVendorShopProfile({
        shop_name:shopName,slug,description,phone:normalizedPhone,current_address:currentAddress,complete_address:completeAddress,
        shop_lat:lat,shop_lng:lng,shop_location_label:locationLabel,show_shop_on_map:showOnMap,
        shop_is_open:shopIsOpen,
        ...(foodBusiness?{shop_hours:shopSchedule}:{}),
        ...(foodBusiness?{preparation_minutes:Number(preparationMinutes)}:{}),
        ...(foodBusiness?{minimum_order_value:Number(minimumOrderValue)}:{}),
        ...(newImage?{shop_image_url:newImage.url}:{}),
        ...(foodBusiness?{food_profile:{cuisine_types:cuisineTypes.split(',').map(value=>value.trim()).filter(Boolean).slice(0,30),cover_image_url:newCover?.url??previousFoodProfile.cover_image_url??null}}:{}),
      })
      setSellerProfile(saved)
      setShopImageFile(null)
      setCoverImageFile(null)
      dirtyRef.current=false
      setSuccess('Shop profile and location settings saved successfully.')
    }catch(cause){
      setError(cause instanceof Error?cause.message:'Your shop settings could not be saved.')
    }finally{setSaving(false)}
  }

  const getCurrentLocation=()=>{
    if(!navigator.geolocation){setError('This browser does not support device location.');return}
    if(!window.isSecureContext){setError('Device location requires HTTPS. Open Vendor Center using its secure HTTPS address and try again.');return}
    setError('');setLocating(true)
    navigator.geolocation.getCurrentPosition(({coords})=>{
      dirtyRef.current=true
      setLatitude(coords.latitude.toFixed(6));setLongitude(coords.longitude.toFixed(6))
      setLocationAccuracy(Number.isFinite(coords.accuracy)?Math.round(coords.accuracy):null)
      setLocating(false)
    },(cause)=>{
      setLocating(false)
      setError(cause.code===1?'Location access was denied. Allow location permission in your browser and try again.':cause.code===2?'Your device could not determine its location. Check GPS and network access, then try again.':'Location lookup timed out. Move near a window or try again.')
    },{enableHighAccuracy:true,timeout:25000,maximumAge:0})
  }

  return <div className="space-y-4" onInput={()=>{dirtyRef.current=true}}>
    <PageHeader eyebrow={<><Store size={12}/> Shop settings</>} title="Your shop, your settings." description="Manage public shop details and map visibility. Verification documents already on file are shown as read-only links." actions={<Button variant="primary" onClick={()=>void save()} disabled={saving||!seller}>{saving?<LoaderCircle size={14} className="animate-spin"/>:<Save size={14}/>} Save all settings</Button>}/>
    {error?<Card className="border border-red-200 bg-red-50 p-3 text-[10px] text-red-800">{error}</Card>:null}
    {success?<Card className="border border-sage-200 bg-sage-50 p-3 text-[10px] text-sage-800">{success}</Card>:null}
    <Card className="p-4 sm:p-5"><div className="mb-4 flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-xl bg-cream-100 text-sage-700"><Building2 size={16}/></span><div><h2 className="font-display text-sm font-semibold text-forest">Shop identity and contact</h2><p className="mt-0.5 text-[9px] text-muted">Seller profile and public shop information</p></div><span className="ml-auto"><Badge tone={seller?.status==='approved'?'forest':'amber'}>{String(seller?.status??'loading')}</Badge></span></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-[10px] font-semibold text-muted">Shop name<input value={shopName} onChange={e=>setShopName(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"/></label>
        <label className="text-[10px] font-semibold text-muted">Shop URL slug<input value={slug} onChange={e=>setSlug(e.target.value.toLowerCase())} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" className="mt-1 h-10 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"/></label>
        <label className="text-[10px] font-semibold text-muted">Business type<input readOnly value={String(seller?.business_type??'').replaceAll('_',' ')} className="mt-1 h-10 w-full rounded-lg border border-line bg-cream-50 px-3 text-xs capitalize text-muted"/></label>
        {['restaurant','grocery_store','bakery','cafe'].includes(String(seller?.business_type??'').toLowerCase())&&<label className="flex items-center gap-2 rounded-lg border border-line p-3 text-[10px] font-semibold text-ink"><input type="checkbox" checked={shopIsOpen} onChange={event=>setShopIsOpen(event.target.checked)}/><span>Restaurant currently accepting food orders<small className="mt-1 block font-normal text-muted">Turn off for a temporary closure; customers cannot order food while closed.</small></span></label>}
        {['restaurant','grocery_store','bakery','cafe'].includes(String(seller?.business_type??'').toLowerCase()) ? <label className="text-[10px] font-semibold text-muted">Preparation time (minutes)<input type="number" min="1" max="1440" step="1" value={preparationMinutes} onChange={e=>setPreparationMinutes(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"/><span className="mt-1 block text-[9px] font-normal text-muted">Shown as your shop’s preparation estimate.</span></label> : null}
        {['restaurant','grocery_store','bakery','cafe'].includes(String(seller?.business_type??'').toLowerCase())&&<label className="text-[10px] font-semibold text-muted">Minimum food order (PKR)<input type="number" min="0" step="1" value={minimumOrderValue} onChange={event=>setMinimumOrderValue(event.target.value)} className="mt-1 h-10 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"/><span className="mt-1 block text-[9px] font-normal text-muted">Set 0 to disable a minimum.</span></label>}
        <label className="text-[10px] font-semibold text-muted">Owner name<input readOnly value={String(seller?.owner_full_name??'')} className="mt-1 h-10 w-full rounded-lg border border-line bg-cream-50 px-3 text-xs text-muted"/></label>
        <label className="text-[10px] font-semibold text-muted">Account email<input readOnly value={String(user?.email??'')} className="mt-1 h-10 w-full rounded-lg border border-line bg-cream-50 px-3 text-xs text-muted"/></label>
        <label className="text-[10px] font-semibold text-muted">Business phone<input value={phone} onChange={e=>{setPhone(e.target.value);setPhoneError('')}} inputMode="tel" maxLength={13} aria-invalid={Boolean(phoneError)} className="mt-1 h-10 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"/>{phoneError?<span role="alert" className="mt-1 block text-[9px] font-normal text-red-700">{phoneError}</span>:null}</label>
        <label className="text-[10px] font-semibold text-muted sm:col-span-2">Shop description<textarea rows={3} value={description} onChange={e=>setDescription(e.target.value)} className="mt-1 w-full rounded-lg border border-line bg-white p-3 text-xs text-ink"/></label>
        <label className="text-[10px] font-semibold text-muted">Current address / area<input value={currentAddress} onChange={e=>setCurrentAddress(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"/></label>
        <label className="text-[10px] font-semibold text-muted sm:col-span-2">Complete address<textarea rows={2} value={completeAddress} onChange={e=>setCompleteAddress(e.target.value)} className="mt-1 w-full rounded-lg border border-line bg-white p-3 text-xs text-ink"/></label>
      </div>
    </Card>
    {['restaurant','grocery_store','bakery','cafe'].includes(String(seller?.business_type??'').toLowerCase())&&<Card className="p-4 sm:p-5"><h2 className="font-display text-sm font-semibold text-forest">Weekly operating hours</h2><p className="mb-3 text-[9px] text-muted">Pakistan time. The Central Backend checks this schedule when a food order is placed.</p><div className="space-y-2">{SHOP_DAYS.map(day=><div key={day} className="grid grid-cols-1 items-center gap-2 rounded-lg border border-line p-2 sm:grid-cols-[1fr_auto_auto_auto]"><label className="flex items-center gap-2 text-[10px] font-semibold capitalize text-ink"><input type="checkbox" checked={shopSchedule[day]?.enabled??false} onChange={event=>setShopSchedule(current=>({...current,[day]:{...current[day],enabled:event.target.checked}}))}/>{day}</label><label className="text-[9px] text-muted">Opens<input type="time" disabled={!shopSchedule[day]?.enabled} value={shopSchedule[day]?.open??'09:00'} onChange={event=>setShopSchedule(current=>({...current,[day]:{...current[day],open:event.target.value}}))} className="ml-1 rounded border border-line px-1 py-1 text-ink"/></label><label className="text-[9px] text-muted">Closes<input type="time" disabled={!shopSchedule[day]?.enabled} value={shopSchedule[day]?.close??'22:00'} onChange={event=>setShopSchedule(current=>({...current,[day]:{...current[day],close:event.target.value}}))} className="ml-1 rounded border border-line px-1 py-1 text-ink"/></label></div>)}</div></Card>}
    <Card className="p-4 sm:p-5"><div className="mb-3 flex items-center gap-2"><MapPin size={16} className="text-sage-700"/><div><h2 className="font-display text-sm font-semibold text-forest">Shop location and public map</h2><p className="text-[9px] text-muted">Exact coordinates are saved to your seller profile; public map visibility is a separate choice.</p></div></div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <label className="block text-[10px] font-semibold text-muted">Public area label<input value={locationLabel} onChange={e=>setLocationLabel(e.target.value)} placeholder="e.g. Gulistan-e-Fatima, Karachi" className="mt-1 h-10 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"/></label>
          <label className="flex items-start gap-2 rounded-xl border border-line bg-cream-50 p-3 text-[10px] leading-relaxed text-ink"><input type="checkbox" className="mt-0.5" checked={showOnMap} onChange={e=>setShowOnMap(e.target.checked)}/><span><strong className="block">Show approximate shop area on public map</strong><span className="mt-0.5 block text-muted">Buyers see only a general area, never your exact coordinates.</span></span></label>
          <div className="flex flex-wrap items-center gap-2"><Button size="sm" variant="secondary" onClick={getCurrentLocation} disabled={locating}><MapPin size={12}/>{locating?'Finding location…':'Use device location'}</Button><span className="text-[9px] text-muted">{locationAccuracy!==null?`Device accuracy: about ${locationAccuracy} m.`:'Uses your device location to place the shop marker.'}</span></div>
        </div>
        <div className="overflow-hidden rounded-xl border border-line bg-cream-50">
          {latitude && longitude && Number.isFinite(Number(latitude)) && Number.isFinite(Number(longitude)) ? (
            <iframe
              title="Shop location map"
              className="h-[260px] w-full border-0"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              src={`https://www.openstreetmap.org/export/embed.html?bbox=${Number(longitude)-0.012}%2C${Number(latitude)-0.009}%2C${Number(longitude)+0.012}%2C${Number(latitude)+0.009}&layer=mapnik&marker=${Number(latitude)}%2C${Number(longitude)}`}
            />
          ) : (
            <div className="grid h-[260px] place-items-center p-6 text-center"><div><MapPin size={24} className="mx-auto text-muted"/><p className="mt-2 text-xs font-semibold text-ink">No shop location set yet</p><p className="mt-1 text-[9px] text-muted">Use device location to place your marker. Your address stays private until you enable public map visibility.</p></div></div>
          )}
          <div className="flex items-center justify-between gap-2 border-t border-line bg-white px-3 py-2 text-[9px] text-muted"><span className="truncate">{locationLabel || completeAddress || 'Private shop location'}</span><Badge tone={showOnMap ? 'sage' : 'neutral'}>{showOnMap ? 'Public area visible' : 'Private only'}</Badge></div>
        </div>
      </div>
    </Card>
    <Card className="p-4 sm:p-5"><div className="mb-3 flex items-center gap-2"><Upload size={16} className="text-sage-700"/><div><h2 className="font-display text-sm font-semibold text-forest">Public shop picture</h2><p className="text-[9px] text-muted">JPG, PNG, WebP or AVIF · maximum 5 MB</p></div></div>{seller?.shop_image_url?<img src={String(seller.shop_image_url)} alt="Current shop" className="mb-3 h-24 w-24 rounded-xl border border-line object-cover"/>:null}<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={e=>setShopImageFile(e.target.files?.[0]??null)} className="block w-full text-[10px]"/>{shopImageFile?<p className="mt-1 text-[9px] text-sage-700">Selected: {shopImageFile.name}</p>:null}</Card>
    {['restaurant','grocery_store','bakery','cafe'].includes(String(seller?.business_type??'').toLowerCase())&&<Card className="space-y-3 p-4 sm:p-5"><div><h2 className="font-display text-sm font-semibold text-forest">Food business profile</h2><p className="text-[9px] text-muted">Cuisine details and the restaurant cover shown with your shop.</p></div><label className="block text-[10px] font-semibold text-muted">Cuisine types<input value={cuisineTypes} onChange={event=>setCuisineTypes(event.target.value)} placeholder="Pakistani, BBQ, Burgers" className="mt-1 h-10 w-full rounded-lg border border-line px-3 text-xs text-ink"/><small className="mt-1 block font-normal">Separate cuisine names with commas.</small></label>{seller?.food_profile?.cover_image_url&&<img src={String(seller.food_profile.cover_image_url)} alt="Current restaurant cover" className="h-28 w-full rounded-xl border border-line object-cover"/>}<label className="block text-[10px] font-semibold text-muted">Restaurant cover image<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={event=>setCoverImageFile(event.target.files?.[0]??null)} className="mt-1 block w-full text-[10px]"/><small className="mt-1 block font-normal">JPG, PNG, WebP or AVIF · maximum 5 MB.</small></label>{coverImageFile&&<p className="text-[9px] text-sage-700">Selected: {coverImageFile.name}</p>}</Card>}
    <Card className="p-4 sm:p-5"><div className="mb-3 flex items-center gap-2"><ShieldCheck size={16} className="text-sage-700"/><div><h2 className="font-display text-sm font-semibold text-forest">Verification documents</h2><p className="text-[9px] text-muted">Saved CNIC and business files remain on record. JTBazar Admin manages verification and document replacement.</p></div></div>
      {loadingDocuments?<p className="text-[10px] text-muted">Loading saved document links…</p>:<div className="flex flex-wrap gap-3 text-[10px]">{documentUrls.cnicFront?<a href={documentUrls.cnicFront} target="_blank" rel="noreferrer" className="text-sage-700 underline">Open saved CNIC front</a>:<span className="text-muted">No CNIC front saved</span>}{documentUrls.cnicBack?<a href={documentUrls.cnicBack} target="_blank" rel="noreferrer" className="text-sage-700 underline">Open saved CNIC back</a>:<span className="text-muted">No CNIC back saved</span>}{documentUrls.verification?<a href={documentUrls.verification} target="_blank" rel="noreferrer" className="text-sage-700 underline">Open saved business PDF</a>:null}</div>}
    </Card>
    <div className="flex justify-end"><Button variant="primary" onClick={()=>void save()} disabled={saving||!seller}>{saving?<LoaderCircle size={14} className="animate-spin"/>:<Save size={14}/>} Save all settings</Button></div>
  </div>
}
