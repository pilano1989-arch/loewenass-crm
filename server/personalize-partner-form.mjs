import {PDFDocument,PDFHexString,PDFName,rgb} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import {PARTNER_FORM_FONT} from './partner-form-font.mjs';
import {validPartnerDetails} from '../lib/crm-partner-forms.mjs';
export async function personalizePartnerForm(bytes,details){
 if(!validPartnerDetails(details.broker_email,details.broker_number))throw Error('Bitte gültige geschäftliche E-Mailadresse und Vermittlernummer angeben.');
 const pdf=await PDFDocument.load(bytes);pdf.registerFontkit(fontkit);
 const form=pdf.getForm(),font=await pdf.embedFont(Uint8Array.from(atob(PARTNER_FORM_FONT),c=>c.charCodeAt(0)),{subset:true});
 for(const [name,value]of [['broker_email',details.broker_email],['broker_number',details.broker_number]]){
  const f=form.getTextField(name),width=f.acroField.getWidgets()[0].getRectangle().width;
  const size=Math.min(8.3,(width-4)/font.widthOfTextAtSize(value,1));if(size<6)throw Error('Die Angabe ist für den Formularkopf zu lang. Bitte eine kürzere geschäftliche E-Mailadresse oder Vermittlernummer verwenden.');
  f.setText(value);f.acroField.dict.set(PDFName.of('DV'),PDFHexString.fromText(value));f.enableReadOnly();f.setFontSize(size);f.updateAppearances(font);
 }
 if(details.draft)for(const page of pdf.getPages())page.drawText('VORABFASSUNG - zentrale Dokumentenfreigabe prüfen',{x:38,y:57,size:8,color:rgb(.48,.27,.12),font});
 pdf.setSubject('Personalisierter Kundenauftrag / Änderungswunsch zum bestehenden Vertrag');pdf.setAuthor('Löwen Assurance');
 return pdf.save({updateFieldAppearances:false});
}
