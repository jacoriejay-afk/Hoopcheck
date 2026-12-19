import type {Photo,PhotoCrop} from "../src/native/mediaSelection";
export type HoopCamPhotoCanvasProps={photo:Photo;disabled:boolean;onBusy:(busy:boolean)=>void;onCrop:(crop:PhotoCrop)=>void;onRotate:()=>void;onCommit:(photo:Photo,action:"next"|"draft")=>Promise<boolean>;canSaveDraft:boolean};
