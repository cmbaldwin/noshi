class NoshisController < ApplicationController
  def index
    @community_backgrounds = approved_backgrounds
    # "Open in editor" from a saved noshi.
    if user_signed_in? && params[:saved]
      @saved_noshi = current_user.saved_noshis.find_by(id: params[:saved])
      @missing_background = saved_noshi_missing_background?(@saved_noshi)
    end
    @noshi = Noshi.from(@saved_noshi&.settings)
  end

  def new
    @noshi = Noshi.from(new_noshi_params)
    @community_backgrounds = approved_backgrounds
    render :index
  end

  def create
    head :no_content
  end

  def about; end
  def privacy; end
  def terms; end

  private

  def approved_backgrounds
    Background.approved.with_attached_image.top_rated
  end

  # A saved design can reference a community background that was later deleted
  # or unapproved. We can still restore everything else, but the background
  # itself is gone — so the view warns the user.
  def saved_noshi_missing_background?(saved)
    return false unless saved

    bg_id = saved.settings["background_id"]
    bg_id.present? && !Background.approved.exists?(id: bg_id)
  end

  def new_noshi_params
    link = params.permit(:ntype, :omotegaki, :names).to_h
    link["names"] = link["names"].split(/[,、\s]+/) if link["names"]
    link.compact_blank
  end
end
