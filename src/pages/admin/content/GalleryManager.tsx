import { useState, useEffect } from "react";
import { useConfirm } from "@/components/shared/ConfirmDialogProvider";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { sanitizeText } from "@/lib/sanitize";
import { cn } from "@/lib/utils";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { ImageUploadField } from "@/components/shared/ImageUploadField";
import { supabase } from "@/integrations/supabase/client";
import { NEW_PATH_UPLOAD } from "@/lib/storageUpload";
import { useAuthContext } from "@/contexts/AuthContext";
import { toast } from "@/hooks/use-toast";
import { FAILURE_NEXT_FORM_KEPT, FAILURE_NEXT_SAME_FILE, showFailureToast } from "@/components/shared/failureToast";
import { refuseWhileOffline } from "@/lib/offline";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Search, Edit, Trash2, Save, Upload, Image as ImageIcon, X,
  Download, LayoutGrid, Grid, List, LayoutList, AlignLeft, ChevronDown, ZoomIn,
  ChevronLeft, ChevronRight,
} from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { FORM_INPUT_CLS, FORM_LABEL_CLS, FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import { deletedNothing, toastNotDeleted } from "@/lib/adminDelete";

interface GalleryImage {
  id: string;
  image_url: string;
  title?: string;
  category: string;
  display_order: number;
  is_published: boolean;
  created_at: string;
}

type ViewMode = "large-icons" | "small-icons" | "details" | "tiles" | "content";

const VIEW_MODES: { value: ViewMode; label: string; Icon: React.ElementType }[] = [
  { value: "large-icons", label: "Large Icons", Icon: LayoutGrid },
  { value: "small-icons", label: "Small Icons", Icon: Grid },
  { value: "details",     label: "Details",     Icon: List },
  { value: "tiles",       label: "Tiles",        Icon: LayoutList },
  { value: "content",     label: "Content",      Icon: AlignLeft },
];

const getImageType = (url: string): string =>
  url.split(".").pop()?.split("?")[0]?.toUpperCase() || "IMAGE";

const getImageName = (image: GalleryImage): string =>
  image.title || `Image #${image.display_order}`;

const formatDate = (dateStr: string): string =>
  new Date(dateStr).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });

export default function GalleryManager() {
  const confirm = useConfirm();
  const { user: currentUser } = useAuthContext();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [selectedImageIds, setSelectedImageIds] = useState<Set<string>>(new Set());
  const [editingImage, setEditingImage] = useState<Partial<GalleryImage> | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>("large-icons");
  const [viewMenuOpen, setViewMenuOpen] = useState(false);
  const [previewImage, setPreviewImage] = useState<GalleryImage | null>(null);

  const categories = ["training", "academy", "kids", "competition", "event"];

  const fetchImages = async (): Promise<GalleryImage[]> => {
    const { data, error } = await supabase
      .from("gallery")
      .select("*")
      .order("display_order", { ascending: true });
    if (error) throw error;
    return (data as any) || [];
  };

  const imagesQuery = useQuery({
    queryKey: ["admin", "gallery"],
    queryFn: fetchImages,
    staleTime: 60_000,
  });
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data: images = [], isPending: loading, refetch } = imagesQuery;

  const handleDownload = async (image: GalleryImage) => {
    try {
      const res = await fetch(image.image_url);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const ext = image.image_url.split(".").pop()?.split("?")[0] || "webp";
      a.download = image.title ? `${image.title}.${ext}` : `gallery-${image.display_order}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      // silently fail - cross-origin images may not be downloadable without CORS
    }
  };

  /** The cropped WebP from `ImageUploadField`; a failure rethrows so the cropper stays open. */
  const handleImageUpload = async (file: File) => {
    setUploadingImage(true);
    try {
      refuseWhileOffline("photo");
      const fileName = `${Date.now()}-${Math.random().toString(36).slice(2)}.webp`;
      const { error: uploadError } = await supabase.storage
        .from("gallery-photos")
        .upload(fileName, file, { ...NEW_PATH_UPLOAD, contentType: "image/webp" });
      if (uploadError) throw uploadError;
      const { data } = supabase.storage.from("gallery-photos").getPublicUrl(fileName);
      setEditingImage((prev) => ({ ...prev, image_url: data.publicUrl }));
    } catch (error) {
      showFailureToast({ title: "Couldn't upload the photo", error, next: FAILURE_NEXT_SAME_FILE });
      throw error;
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSave = async () => {
    if (!editingImage) return;
    if (!editingImage.image_url) { toast({ title: "Image required", description: "Please upload an image first", variant: "destructive" }); return; }
    const payload = {
      title: editingImage.title ? sanitizeText(editingImage.title) : null,
      category: editingImage.category || "training",
      image_url: editingImage.image_url,
      display_order: Number.isFinite(editingImage.display_order)
        ? Number(editingImage.display_order)
        : images.length + 1,
      is_published: Boolean(editingImage.is_published),
    };
    try {
      refuseWhileOffline("change");
      if (editingImage.id) {
        const { error } = await supabase.from("gallery").update(payload).eq("id", editingImage.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("gallery")
          .insert([{ ...payload, uploaded_by: currentUser?.id ?? null }] as any);
        if (error) throw error;
      }
      await refetch();
      setSelectedImageIds(new Set());
      setDialogOpen(false);
      setEditingImage(null);
    } catch (error) {
      showFailureToast({ title: "Couldn't save the photo", error, unchanged: "Nothing was saved.", next: FAILURE_NEXT_FORM_KEPT });
    }
  };

  const handleDelete = async (id: string) => {
    if (!(await confirm({
      title: "DELETE IMAGE",
      description: "Are you sure you want to delete this image?",
      confirmLabel: "Delete",
      destructive: true,
    }))) return;
    try {
      refuseWhileOffline("change");
      const { data: removed, error } = await supabase.from("gallery").delete().eq("id", id).select("id");
      if (error) throw error;
      if (deletedNothing(removed)) { toastNotDeleted(); return; }
      await refetch();
      setSelectedImageIds(new Set());
    } catch (error) {
      showFailureToast({ title: "Couldn't delete the photo", error, unchanged: "The photo is still in the gallery." });
    }
  };

  const toggleSelectedImage = (id: string) => {
    setSelectedImageIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const selectAllFiltered = () => setSelectedImageIds(new Set(filteredImages.map((img) => img.id)));
  const clearSelection = () => setSelectedImageIds(new Set());

  const handleBulkDelete = async () => {
    const ids = Array.from(selectedImageIds);
    if (ids.length === 0) return;
    if (!(await confirm({
      title: "DELETE IMAGES",
      description: `Delete ${ids.length} selected image(s)? This action cannot be undone.`,
      confirmLabel: "Delete",
      destructive: true,
    }))) return;
    try {
      refuseWhileOffline("change");
      const { data: removed, error } = await supabase.from("gallery").delete().in("id", ids).select("id");
      if (error) throw error;
      if (deletedNothing(removed)) { toastNotDeleted(); return; }
      await refetch();
      setSelectedImageIds(new Set());
    } catch (error) {
      showFailureToast({ title: "Couldn't delete the selected photos", error, unchanged: "They are all still in the gallery." });
    }
  };

  const openAddDialog = () => {
    setEditingImage({ title: "", category: "training", image_url: "", display_order: images.length + 1, is_published: true });
    setDialogOpen(true);
  };

  const categoryCount = images.reduce<Record<string, number>>((acc, img) => {
    acc[img.category] = (acc[img.category] || 0) + 1;
    return acc;
  }, {});

  const filteredImages = images.filter((img) => {
    const matchesSearch =
      (img.title?.toLowerCase().includes(searchQuery.toLowerCase()) || false) ||
      img.category.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = selectedCategory === "all" || img.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!previewImage) return;
      const idx = filteredImages.findIndex((img) => img.id === previewImage.id);
      if (e.key === "Escape") setPreviewImage(null);
      else if (e.key === "ArrowLeft" && idx > 0) setPreviewImage(filteredImages[idx - 1]);
      else if (e.key === "ArrowRight" && idx < filteredImages.length - 1) setPreviewImage(filteredImages[idx + 1]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [previewImage, filteredImages]);

  // Shared action buttons for non-grid views

  const RowActions = ({ image }: { image: GalleryImage }) => (
    <div className="flex items-center gap-1">
      <Tooltip delayDuration={0}>
        <TooltipTrigger asChild>
          <Button type="button" variant="ghost" size="icon" data-help="gallery-download"
            className="h-8 w-8 hover:bg-accent/10 hover:text-foreground"
            onClick={() => handleDownload(image)}>
            <Download className="h-4 w-4" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="top">Download</TooltipContent>
      </Tooltip>
      <Tooltip delayDuration={0}>
        <TooltipTrigger asChild>
          <Button type="button" variant="ghost" size="icon" data-help="gallery-edit"
            className="h-8 w-8 hover:bg-accent/10 hover:text-foreground"
            onClick={() => { setEditingImage(image); setDialogOpen(true); }}>
            <Edit className="h-4 w-4" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="top">Edit</TooltipContent>
      </Tooltip>
      <Tooltip delayDuration={0}>
        <TooltipTrigger asChild>
          <Button type="button" variant="ghost" size="icon" data-help="gallery-delete"
            className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={() => handleDelete(image.id)}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="top">Delete</TooltipContent>
      </Tooltip>
    </div>
  );

  const renderLargeIcons = () => (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-4" data-help="gallery-grid">
      {filteredImages.map((image) => (
        <div key={image.id} data-help="gallery-image" className="group relative rounded-xl overflow-hidden bg-muted/30">
          <button
            type="button"
            data-help="gallery-select"
            onClick={(e) => { e.stopPropagation(); toggleSelectedImage(image.id); }}
            className={cn(
              "absolute top-2 left-2 z-20 w-6 h-6 rounded border-2 flex items-center justify-center text-xs font-black transition-colors",
              selectedImageIds.has(image.id) ? "bg-accent border-accent text-accent-foreground" : "bg-black/50 border-white/60 text-white"
            )}
            aria-label={selectedImageIds.has(image.id) ? "Deselect image" : "Select image"}
          >
            {selectedImageIds.has(image.id) ? "✓" : ""}
          </button>
          <div className="relative aspect-[4/3] cursor-zoom-in" onDoubleClick={() => setPreviewImage(image)}>
            <img src={image.image_url} alt={image.title || "Gallery image"} className="absolute inset-0 w-full h-full object-cover" />
            <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1.5">
              {image.title && <p className="text-white text-sm font-semibold text-center px-2 leading-tight">{image.title}</p>}
              <span className="text-xs px-2 py-0.5 rounded bg-accent text-white">{image.category}</span>
              <div className="flex items-center gap-1 mt-0.5">
                {[
                  { icon: Download, label: "Download", help: "gallery-download", action: () => handleDownload(image) },
                  { icon: Edit,     label: "Edit",     help: "gallery-edit", action: () => { setEditingImage(image); setDialogOpen(true); } },
                  { icon: Trash2,   label: "Delete",   help: "gallery-delete", action: () => handleDelete(image.id), danger: true },
                ].map(({ icon: Icon, label, help, action, danger }) => (
                  <Tooltip key={label} delayDuration={0}>
                    <TooltipTrigger asChild>
                      <Button type="button" variant="ghost" size="icon" data-help={help}
                        className={cn("h-7 w-7 bg-white/10 text-white hover:text-white", danger ? "hover:bg-destructive/80" : "hover:bg-white/20")}
                        onClick={action}>
                        <Icon className="h-3.5 w-3.5" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="top">{label}</TooltipContent>
                  </Tooltip>
                ))}
              </div>
            </div>
          </div>
          {!image.is_published && (
            <div className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-destructive text-destructive-foreground text-[10px] font-medium">
              Unpublished
            </div>
          )}
        </div>
      ))}
    </div>
  );

  const renderSmallIcons = () => (
    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2" data-help="gallery-grid">
      {filteredImages.map((image) => (
        <div key={image.id} data-help="gallery-image" className="group relative rounded-xl overflow-hidden bg-muted/30">
          <button
            type="button"
            data-help="gallery-select"
            onClick={(e) => { e.stopPropagation(); toggleSelectedImage(image.id); }}
            className={cn(
              "absolute top-1 left-1 z-20 w-4 h-4 rounded border flex items-center justify-center text-[9px] font-black transition-colors",
              selectedImageIds.has(image.id) ? "bg-accent border-accent text-accent-foreground" : "bg-black/50 border-white/60 text-white"
            )}
            aria-label={selectedImageIds.has(image.id) ? "Deselect" : "Select"}
          >
            {selectedImageIds.has(image.id) ? "✓" : ""}
          </button>
          <div className="relative aspect-[4/3] cursor-zoom-in" onDoubleClick={() => setPreviewImage(image)}>
            <img src={image.image_url} alt={image.title || ""} className="absolute inset-0 w-full h-full object-cover" />
            <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-0.5">
              {[
                { icon: Download, label: "Download", help: "gallery-download", action: () => handleDownload(image) },
                { icon: Edit,     label: "Edit",     help: "gallery-edit", action: () => { setEditingImage(image); setDialogOpen(true); } },
                { icon: Trash2,   label: "Delete",   help: "gallery-delete", action: () => handleDelete(image.id), danger: true },
              ].map(({ icon: Icon, label, help, action, danger }) => (
                <Tooltip key={label} delayDuration={0}>
                  <TooltipTrigger asChild>
                    <Button type="button" variant="ghost" size="icon" data-help={help}
                      className={cn("h-6 w-6 bg-white/10 text-white hover:text-white", danger ? "hover:bg-destructive/80" : "hover:bg-white/20")}
                      onClick={action}>
                      <Icon className="h-3 w-3" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="top">{label}</TooltipContent>
                </Tooltip>
              ))}
            </div>
          </div>
          {!image.is_published && (
            <div className="absolute bottom-0 inset-x-0 bg-destructive/90 text-destructive-foreground text-[9px] text-center py-0.5 font-medium">
              Unpublished
            </div>
          )}
        </div>
      ))}
    </div>
  );

  const renderDetails = () => (
    <div className="bg-muted/30 rounded-xl overflow-hidden" data-help="gallery-grid">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px]">
          <thead className="bg-muted/50 sticky top-0 z-10">
            <tr className="border-b border-accent/20">
              <th className="text-left p-3 font-black text-xs w-14"></th>
              <th className="text-left p-3 font-black text-xs">Name</th>
              <th className="text-left p-3 font-black text-xs">Type</th>
              <th className="text-left p-3 font-black text-xs">Category</th>
              <th className="text-left p-3 font-black text-xs">Date Added</th>
              <th className="text-right p-3 font-black text-xs">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredImages.map((image) => (
              <tr key={image.id} data-help="gallery-image" className="border-b border-accent/10 hover:bg-muted/20">
                <td className="p-3">
                  <div className="w-10 h-10 rounded-lg bg-muted/50 overflow-hidden shrink-0 flex items-center justify-center cursor-zoom-in" onDoubleClick={() => setPreviewImage(image)}>
                    <img src={image.image_url} alt="" className="w-full h-full object-contain" />
                  </div>
                </td>
                <td className="p-3 text-sm">
                  <p className="font-medium text-foreground">{getImageName(image)}</p>
                  {!image.is_published && <span className="text-[11px] text-destructive">Unpublished</span>}
                </td>
                <td className="p-3 text-sm text-muted-foreground">{getImageType(image.image_url)}</td>
                <td className="p-3 text-sm text-muted-foreground capitalize">{image.category}</td>
                <td className="p-3 text-sm text-muted-foreground whitespace-nowrap">{formatDate(image.created_at)}</td>
                <td className="p-3">
                  <div className="flex items-center justify-end">
                    <RowActions image={image} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  const renderTiles = () => (
    <div className="grid gap-2" data-help="gallery-grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))" }}>
      {filteredImages.map((image) => (
        <div key={image.id} data-help="gallery-image" className="group flex items-center gap-3 bg-card border border-border rounded-xl p-2 hover:border-accent/50 transition-colors">
          <div className="w-12 h-12 rounded-lg bg-muted/50 overflow-hidden shrink-0 flex items-center justify-center cursor-zoom-in" onDoubleClick={() => setPreviewImage(image)}>
            <img src={image.image_url} alt={image.title || ""} className="w-full h-full object-contain" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold truncate leading-tight">{getImageName(image)}</p>
            <p className="text-xs text-muted-foreground capitalize">{image.category}</p>
            <p className="text-xs text-muted-foreground">{getImageType(image.image_url)}</p>
            {!image.is_published && <p className="text-[10px] text-destructive">Unpublished</p>}
          </div>
          <div className="flex flex-col gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
            {[
              { icon: Download, label: "Download", help: "gallery-download", action: () => handleDownload(image) },
              { icon: Edit,     label: "Edit",     help: "gallery-edit", action: () => { setEditingImage(image); setDialogOpen(true); } },
              { icon: Trash2,   label: "Delete",   help: "gallery-delete", action: () => handleDelete(image.id), danger: true },
            ].map(({ icon: Icon, label, help, action, danger }) => (
              <Tooltip key={label} delayDuration={0}>
                <TooltipTrigger asChild>
                  <Button type="button" variant="ghost" size="icon" data-help={help}
                    className={cn("h-6 w-6", danger ? "text-destructive hover:bg-destructive/10 hover:text-destructive" : "hover:bg-accent/10 hover:text-foreground")}
                    onClick={action}>
                    <Icon className="h-3 w-3" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="right">{label}</TooltipContent>
              </Tooltip>
            ))}
          </div>
        </div>
      ))}
    </div>
  );

  const renderContent = () => (
    <div className="space-y-1" data-help="gallery-grid">
      {filteredImages.map((image) => (
        <div key={image.id} data-help="gallery-image" className="group flex items-center gap-3 bg-card border border-border rounded-xl px-3 py-2 hover:border-accent/50 transition-colors">
          <div className="rounded-lg bg-muted/50 overflow-hidden shrink-0 flex items-center justify-center cursor-zoom-in" style={{ width: 56, height: 56 }} onDoubleClick={() => setPreviewImage(image)}>
            <img src={image.image_url} alt={image.title || ""} className="w-full h-full object-contain" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold truncate">{getImageName(image)}</p>
            <p className="text-xs text-muted-foreground capitalize">
              {image.category} · {getImageType(image.image_url)} · {formatDate(image.created_at)}
            </p>
            {!image.is_published && <p className="text-[11px] text-destructive">Unpublished</p>}
          </div>
          <div className="opacity-0 group-hover:opacity-100 transition-opacity">
            <RowActions image={image} />
          </div>
        </div>
      ))}
    </div>
  );

  const renderGallery = () => {
    if (filteredImages.length === 0) {
      return (
        <div className="text-center py-16 text-muted-foreground" data-help="gallery-grid">
          <ImageIcon className="w-16 h-16 mx-auto mb-4 opacity-50" />
          <p>No images found</p>
        </div>
      );
    }
    switch (viewMode) {
      case "large-icons": return renderLargeIcons();
      case "small-icons": return renderSmallIcons();
      case "details":     return renderDetails();
      case "tiles":       return renderTiles();
      case "content":     return renderContent();
    }
  };

  const activeView = VIEW_MODES.find((v) => v.value === viewMode)!;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="GALLERY MANAGER"
        subtitle="Manage academy gallery images"
        actions={
          <button
            type="button"
            data-help="gallery-add"
            onClick={openAddDialog}
            className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2"
          >
            <span className="text-xl leading-none">+</span>Add Image
          </button>
        }
      />

      {/* Filters + view mode */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
          <Input
            data-help="gallery-search"
            placeholder="Search images..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className={cn(FORM_INPUT_CLS, "pl-9")}
          />
        </div>
        <Select value={selectedCategory} onValueChange={setSelectedCategory}>
          <SelectTrigger data-help="gallery-category-filter" className={cn(
            FORM_SELECT_TRIGGER_CLS, "w-[180px]",
            selectedCategory !== "all" && "border-accent bg-accent/5"
          )}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Categories ({images.length})</SelectItem>
            {categories.map((cat) => (
              <SelectItem key={cat} value={cat}>
                {cat.charAt(0).toUpperCase() + cat.slice(1)} ({categoryCount[cat] ?? 0})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Popover open={viewMenuOpen} onOpenChange={setViewMenuOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              data-help="gallery-view-mode"
              className="ml-auto rounded-xl bg-card border border-border px-3 py-2 text-sm font-semibold text-foreground hover:bg-white hover:text-black hover:border-white transition-colors flex items-center gap-2"
            >
              <activeView.Icon className="w-4 h-4" />
              {activeView.label}
              <ChevronDown className="w-3.5 h-3.5 opacity-60" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-44 p-1">
            {VIEW_MODES.map(({ value, label, Icon }) => (
              <button
                key={value}
                type="button"
                onClick={() => { setViewMode(value); setViewMenuOpen(false); }}
                className={cn(
                  "w-full flex items-center gap-2.5 px-3 py-2 text-sm rounded-lg hover:bg-accent/10 transition-colors",
                  viewMode === value ? "text-accent font-semibold" : "text-foreground"
                )}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {label}
              </button>
            ))}
          </PopoverContent>
        </Popover>
      </div>

      {/* Bulk actions - flat, no container */}
      <div className="flex flex-wrap items-center justify-between gap-3" data-help="gallery-bulk">
        <p className="text-sm text-muted-foreground">
          {selectedImageIds.size > 0
            ? `${selectedImageIds.size} image(s) selected`
            : `${filteredImages.length} image${filteredImages.length !== 1 ? "s" : ""}`}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={selectAllFiltered}
            disabled={filteredImages.length === 0}
            className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-white hover:text-black hover:border-white transition-colors disabled:opacity-50 disabled:pointer-events-none"
          >
            Select All Filtered
          </button>
          <button
            type="button"
            onClick={clearSelection}
            disabled={selectedImageIds.size === 0}
            className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-white hover:text-black hover:border-white transition-colors disabled:opacity-50 disabled:pointer-events-none"
          >
            Clear Selection
          </button>
          <button
            type="button"
            data-help="gallery-delete-selected"
            onClick={handleBulkDelete}
            disabled={selectedImageIds.size === 0}
            className="rounded-xl bg-card border border-destructive/50 px-4 py-2 text-sm font-semibold text-destructive hover:bg-destructive hover:text-destructive-foreground hover:border-destructive transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
          >
            <Trash2 className="w-4 h-4" />
            Delete Selected
          </button>
        </div>
      </div>

      <p className="flex items-center gap-1.5 text-xs text-muted-foreground/50 -mt-2">
        <ZoomIn className="w-3.5 h-3.5 shrink-0" />
        Double-click any image for full preview · Press ESC to close
      </p>

      {/* Gallery - a failed load is the recovery box, never an empty gallery. */}
      {loadFailed(imagesQuery) ? (
        <AdminLoadFailed title="Couldn't load the gallery" queries={[imagesQuery]} />
      ) : loading ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="bg-muted/30 rounded-xl animate-pulse aspect-[4/3]" />
            ))}
          </div>
          <AdminSlowLine />
        </div>
      ) : (
        renderGallery()
      )}

      {/* Lightbox - portal to document.body to escape admin layout stacking context */}
      {previewImage && createPortal(
        (() => {
          const idx = filteredImages.findIndex((img) => img.id === previewImage.id);
          const total = filteredImages.length;
          const goPrev = (e: React.MouseEvent) => {
            e.stopPropagation();
            if (idx > 0) setPreviewImage(filteredImages[idx - 1]);
          };
          const goNext = (e: React.MouseEvent) => {
            e.stopPropagation();
            if (idx < total - 1) setPreviewImage(filteredImages[idx + 1]);
          };
          return (
            <div
              className="fixed inset-0 z-[9999] bg-black/95 flex items-center justify-center"
              onClick={() => setPreviewImage(null)}
            >
              <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/70 to-transparent pointer-events-none" />

              <div className="absolute top-5 left-1/2 -translate-x-1/2 px-3 py-1 rounded-xl bg-white/10 border border-white/15 text-white text-xs font-semibold tabular-nums pointer-events-none">
                {idx + 1} / {total}
              </div>

              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="absolute top-4 right-4 rounded-xl bg-white/10 border border-white/15 p-2 hover:bg-white/20 hover:border-white/30 transition-colors"
                aria-label="Close preview"
              >
                <X className="w-5 h-5 text-white" />
              </button>

              <button
                type="button"
                onClick={goPrev}
                disabled={idx === 0}
                className="absolute left-4 top-1/2 -translate-y-1/2 rounded-xl bg-white/10 border border-white/15 px-3 py-4 hover:bg-white/20 hover:border-white/30 transition-colors disabled:opacity-20 disabled:pointer-events-none"
                aria-label="Previous image"
              >
                <ChevronLeft className="w-6 h-6 text-white" />
              </button>

              <img
                src={previewImage.image_url}
                alt={previewImage.title || "Gallery image"}
                className="max-w-[80vw] max-h-[80vh] object-contain rounded-xl shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              />

              <button
                type="button"
                onClick={goNext}
                disabled={idx === total - 1}
                className="absolute right-4 top-1/2 -translate-y-1/2 rounded-xl bg-white/10 border border-white/15 px-3 py-4 hover:bg-white/20 hover:border-white/30 transition-colors disabled:opacity-20 disabled:pointer-events-none"
                aria-label="Next image"
              >
                <ChevronRight className="w-6 h-6 text-white" />
              </button>

              <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/70 to-transparent pointer-events-none" />

              {(previewImage.title || previewImage.category) && (
                <div
                  className="absolute bottom-6 left-1/2 -translate-x-1/2 px-4 py-2 bg-white/10 border border-white/15 rounded-xl text-white text-sm flex items-center gap-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  {previewImage.title && <span className="font-semibold">{previewImage.title}</span>}
                  {previewImage.title && previewImage.category && <span className="opacity-40">·</span>}
                  <span className="capitalize text-white/60">{previewImage.category}</span>
                </div>
              )}
            </div>
          );
        })(),
        document.body
      )}

      <Dialog open={dialogOpen} onOpenChange={(open) => { setDialogOpen(open); if (!open) setEditingImage(null); }}>
        <DialogContent className="max-w-2xl w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
          <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
            <DialogTitle className="text-2xl font-black tracking-wider">
              <span className="text-muted-foreground/50">{editingImage?.id ? "EDIT" : "ADD"}</span>{" "}
              <span className="text-foreground">IMAGE</span>
            </DialogTitle>
          </DialogHeader>

          {editingImage && (
            <>
              <div
                className="flex-1 overflow-y-auto px-6 py-5
                  [&::-webkit-scrollbar]:w-1.5
                  [&::-webkit-scrollbar-track]:bg-transparent
                  [&::-webkit-scrollbar-thumb]:bg-sage/40
                  [&::-webkit-scrollbar-thumb]:rounded-full
                  [&::-webkit-scrollbar-thumb]:hover:bg-sage/70"
                style={{ scrollbarWidth: "thin", scrollbarColor: "hsl(var(--sage) / 0.4) transparent" }}
              >
                <div className="space-y-4">

                  <div className="space-y-1.5" data-help="gallery-form-image">
                    <Label className={FORM_LABEL_CLS}>Image *</Label>
                    <ImageUploadField spec="gallery" onChange={handleImageUpload}>
                      {({ open, dragProps, dragging, busy }) => (
                        <button
                          type="button"
                          onClick={open}
                          {...dragProps}
                          disabled={uploadingImage || busy}
                          className={cn(
                            "w-full flex items-center justify-center gap-2 border-2 border-dashed border-border rounded-xl p-6 cursor-pointer hover:border-accent transition-colors disabled:cursor-default",
                            dragging && "border-accent"
                          )}
                        >
                          {uploadingImage ? (
                            <span className="text-sm text-muted-foreground">Uploading...</span>
                          ) : editingImage.image_url ? (
                            <img src={editingImage.image_url} alt="Preview" className="max-h-48 rounded-xl" />
                          ) : (
                            <>
                              <Upload className="w-5 h-5 text-muted-foreground" />
                              <span className="text-sm text-muted-foreground">Click to upload image</span>
                            </>
                          )}
                        </button>
                      )}
                    </ImageUploadField>
                  </div>

                  <div className="space-y-1.5" data-help="gallery-form-title">
                    <Label className={FORM_LABEL_CLS}>Title</Label>
                    <Input
                      value={editingImage.title || ""}
                      onChange={(e) => setEditingImage({ ...editingImage, title: e.target.value })}
                      placeholder="Optional"
                      className={FORM_INPUT_CLS}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5" data-help="gallery-form-category">
                      <Label className={FORM_LABEL_CLS}>Category *</Label>
                      <Select
                        value={editingImage.category || "training"}
                        onValueChange={(value) => setEditingImage({ ...editingImage, category: value })}
                      >
                        <SelectTrigger className={FORM_SELECT_TRIGGER_CLS}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {categories.map((cat) => (
                            <SelectItem key={cat} value={cat}>{cat.charAt(0).toUpperCase() + cat.slice(1)}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5" data-help="gallery-form-order">
                      <Label className={FORM_LABEL_CLS}>Display Order</Label>
                      <Input
                        type="number"
                        value={editingImage.display_order ?? ""}
                        onChange={(e) => setEditingImage({ ...editingImage, display_order: Number(e.target.value) })}
                        className={FORM_INPUT_CLS}
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-3 rounded-xl bg-card border border-border px-4 py-3" data-help="gallery-form-published">
                    <Switch
                      checked={Boolean(editingImage.is_published)}
                      onCheckedChange={(checked) => setEditingImage({ ...editingImage, is_published: checked })}
                    />
                    <div>
                      <p className="text-sm font-semibold">Published</p>
                      <p className="text-xs text-muted-foreground">Visible on the public gallery</p>
                    </div>
                  </div>

                </div>
              </div>

              <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => { setDialogOpen(false); setEditingImage(null); }}
                  className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-help="gallery-save"
                  onClick={handleSave}
                  className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2"
                >
                  <Save className="w-4 h-4" /> Save Image
                </button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
